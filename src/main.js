const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage, screen, dialog, session, clipboard } = require('electron');
const log = require('./logger');
const updater = require('./updater');
const path = require('path');
const fs = require('fs');
const store = require('./store');
const hk = require('./housekeeping');

// Ghi log mọi lệnh từ giao diện: tên lệnh, tham số (đã giấu token/rút gọn), kết quả hoặc lỗi, thời gian.
{
  const handle = ipcMain.handle.bind(ipcMain);
  let n = 0;
  ipcMain.handle = (ch, fn) => handle(ch, async (e, ...args) => {
    const id = ++n, t0 = Date.now();
    log.info('ipc', `→ [i${id}] ${ch}`, args.length ? { args } : undefined);
    try {
      const r = await fn(e, ...args);
      log.info('ipc', `← [i${id}] ${ch} OK (${Date.now() - t0}ms)`, r === undefined ? undefined : { result: r });
      return r;
    } catch (err) {
      log.error('ipc', `✗ [i${id}] ${ch} LỖI (${Date.now() - t0}ms): ${err.message}`);
      throw err;
    }
  });
}
const { YouTrack, deadlineOf } = require('./youtrack');
const { evaluate, diffEvents } = require('./notifier');
const { createHistory } = require('./history');
const { createScheduler } = require('./scheduler');
const R = require('./rules');
const I18n = require('./i18n');
const { tr } = I18n;

app.setAppUserModelId('com.company.youtrack-desktop');
// Thư mục dữ liệu có thể được chuyển sang chỗ khác (Cài đặt → Dữ liệu). Phải xử lý trước khi Electron mở thư mục dữ liệu / lấy khóa một-cửa-sổ.
const DEFAULT_DATA_DIR = app.getPath('userData');
const DATA_DIR = hk.resolveDataDir(DEFAULT_DATA_DIR);
if (DATA_DIR !== DEFAULT_DATA_DIR) { app.setPath('userData', DATA_DIR); app.setPath('sessionData', DATA_DIR); }
if (!app.requestSingleInstanceLock()) app.quit();

let win, tray, timerHandle, quitting = false;
let cfg, me = null, statesCache = null, dueChecked = false;
let cache = { tasks: [], error: null, at: null };
const memo = new Map();
const icon = () => nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'icon.png'));

// ---- lưu trạng thái nhỏ trong userData ----
const userFile = n => path.join(app.getPath('userData'), n);
const loadJson = (n, d) => { try { return JSON.parse(fs.readFileSync(userFile(n), 'utf8')); } catch { return d; } };
const saveJson = (n, v) => { fs.mkdirSync(app.getPath('userData'), { recursive: true }); fs.writeFileSync(userFile(n), JSON.stringify(v)); };
const POLL_MS = 30e3;
const { Live } = require('./live');
let live = null;
let pendingEvents = []; // sự kiện xảy ra ngoài giờ làm việc, chờ báo (lưu pending.json để không mất khi tắt app)
let secondaryAt = 0; // lần gần nhất hỏi các truy vấn phụ (mention, QA, việc báo cáo…)
const SECONDARY_MS = 60e3; // truy vấn phụ không cần nhanh như danh sách chính: 1 phút/lần
const savePending = () => saveJson('pending.json', pendingEvents);
const EVENT_KEEP_MS = 8 * 3600e3, PENDING_KEEP_MS = 3 * 864e5, DIGEST_OVER = 5;
let watchIds = []; // id các việc báo cáo / QA đang theo dõi (để SSE báo ngay khi chúng đổi)
let failCount = 0, connAlerted = false; // mất kết nối YouTrack liên tục
function saveMemo() { // nhớ việc đã nhắc / snooze để mở lại app không nhắc lại từ đầu
  const now = Date.now();
  for (const [k, v] of memo) if (v < now - 864e5) memo.delete(k);
  while (memo.size > 3000) memo.delete(memo.keys().next().value);
  saveJson('memo.json', [...memo]);
}
// nhiều sự kiện cùng lúc (vd sáng đầu giờ) thì gom thành một bản tóm tắt thay vì bật cả loạt popup
function digest(list) {
  list = list.filter(a => !a.at || Date.now() - a.at < PENDING_KEEP_MS);
  if (list.length <= DIGEST_OVER) return list;
  return [{ title: tr('notify.digestTitle', list.length), body: list.map(a => '• ' + a.title).join('\n'), tag: 'digest', event: true, snoozable: false, keys: [], at: Date.now(), hids: list.flatMap(a => a.hids || []),
    items: list.flatMap(a => a.items || []).filter((x, i, arr) => arr.findIndex(y => y.id === x.id) === i).slice(0, 5) }];
}
async function addCommentSnippets(c, list) { // kèm đoạn trích comment vào thông báo comment
  for (const a of list) {
    if (a.tag !== 'comment' && a.tag !== 'watchcomment') continue;
    for (const it of a.items || []) {
      const snip = await c.lastCommentText(it.id).catch(() => '');
      if (snip) a.body = a.body.split('\n').flatMap(l => (l.startsWith(it.key + ':') ? [l, '   “' + snip + '”'] : [l])).join('\n');
    }
  }
}
let history = null; // lịch sử thông báo cho tab "Thông báo" (notifs.json)
let scheduler = null; // hẹn giờ đổi trạng thái task (schedules.json)

// Đến giờ hẹn: đổi trạng thái như người dùng đã chọn. Đã ở đúng trạng thái đó thì thôi.
async function runSchedule(s) {
  const c = client();
  const [cur] = await c.queryTasks('issue id: ' + s.key);
  if (!cur) throw new Error(tr('sched.errNotFound', s.key));
  if (cur.state === s.state) return { note: tr('sched.noteAlready') };
  await c.setState(s.taskId, s.state);
  log.info('schedule', `Đã hẹn giờ đổi ${s.key}: ${cur.state} → ${s.state}`);
  await refresh({ silent: true, touched: s.taskId }); // thay đổi do chính app làm nên không tự báo "đổi trạng thái"
  return { note: cur.state + ' → ' + s.state };
}
function notifyScheduleResult(s) {
  const ok = s.status === 'done';
  const a = {
    tag: 'schedule', event: true, snoozable: false, keys: [], at: Date.now(), items: [{ id: s.taskId, key: s.key, summary: s.summary }],
    title: ok ? tr('sched.doneTitle', s.key, s.state) : s.status === 'missed' ? tr('sched.missedTitle', s.key) : tr('sched.failTitle', s.key),
    body: `${s.key}: ${s.summary}` + (ok ? (s.note ? ' (' + s.note + ')' : '') + (s.late ? '\n' + tr('sched.lateNote') : '') : s.status === 'missed' ? '\n' + tr('sched.missedBody', s.state) : '\n' + (s.error || '')),
  };
  if (history) a.hids = [history.add(a)];
  fire(a);
}
let seen = null;   // ảnh chụp để phát hiện task/comment/mention mới

// Tự khởi động cùng máy. Electron không hỗ trợ setLoginItemSettings trên Linux nên ghi file autostart theo chuẩn XDG.
function setAutoStart(on) {
  if (process.platform !== 'linux') return app.setLoginItemSettings({ openAtLogin: on });
  const file = path.join(app.getPath('appData'), 'autostart', 'youtrack-desktop.desktop');
  try {
    if (!on) return fs.rmSync(file, { force: true });
    if (!app.isPackaged) return; // chạy từ mã nguồn thì không đăng ký
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `[Desktop Entry]\nType=Application\nName=YouTrack Desktop\nExec="${process.execPath}"\nIcon=youtrack-desktop\nTerminal=false\n`);
  } catch (e) { log.warn('autostart', 'Không đặt được tự khởi động: ' + e.message); }
}

const client = () => new YouTrack({
  baseUrl: cfg.baseUrl, token: store.getToken(cfg), dueField: cfg.dueField, stateField: cfg.stateField, dueTime: '17:30',
});
const configured = () => cfg.baseUrl && cfg.tokenEnc;

// ---- cửa sổ chính ----
function showWindow() {
  if (!win || win.isDestroyed()) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (configured()) refresh({ silent: true }); // lấy dữ liệu mới ngay khi mở lại cửa sổ
}

function createWindow() {
  win = new BrowserWindow({
    width: 1100, height: 760, minWidth: 820, minHeight: 540,
    title: 'YouTrack Desktop', icon: icon(), autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } }); // thu xuống khay hệ thống
}

// ---- cảnh báo: chỉ dùng popup của app (có nút Snooze / Xong), không dùng toast Windows để khỏi báo trùng ----
let alerts = [], alertSeq = 0, alertWin = null, alertReady = false;

function sweepAlerts() { // cảnh báo sự kiện không ai xem quá lâu thì tự gỡ, tránh chất đống
  const keep = alerts.filter(a => !a.event || Date.now() - (a.at || Date.now()) < EVENT_KEEP_MS);
  if (keep.length !== alerts.length) { alerts = keep; syncAlertWin(); }
}

function fire(a) {
  a.at ||= Date.now();
  // sự kiện (a.event) thì giữ đủ từng cái để không mất tin; cảnh báo định kỳ cùng loại thì thay bản cũ
  if (a.event && alerts.some(x => x.title === a.title && x.body === a.body)) return;
  a.id = ++alertSeq;
  if (!a.event) {
    alerts = alerts.filter(x => x.tag !== a.tag);
    a.hids = [history.add(a)]; // sự kiện thì đã ghi lịch sử từ lúc phát hiện (runChecks)
  }
  alerts.push(a);
  syncAlertWin();
}

function sendToWindow(channel, data) { // mở cửa sổ rồi mới gửi; cửa sổ vừa tạo thì chờ giao diện nạp xong
  showWindow();
  const send = () => win?.webContents.send(channel, data);
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send); else send();
}
const COMMENT_TAGS = ['comment', 'watchcomment', 'mention']; // thông báo loại này thì đưa tới đúng comment
const openTaskInApp = (it, tag) => sendToWindow('open:task', { id: it.id, key: it.key, summary: it.summary, comment: COMMENT_TAGS.includes(tag) });
// Nút "Mở app" trên popup: một task thì mở task đó, nhiều task thì mở tab Thông báo để chọn
function openAlertInApp(a) {
  if (a.items.length === 1) openTaskInApp(a.items[0], a.tag);
  else if (a.items.length) sendToWindow('open:notifs');
  else showWindow();
}

function syncAlertWin() {
  if (!alerts.length) { if (alertWin && !alertWin.isDestroyed()) alertWin.close(); return; }
  if (!alertWin || alertWin.isDestroyed()) {
    const wa = screen.getPrimaryDisplay().workArea;
    alertReady = false;
    alertWin = new BrowserWindow({
      width: 420, height: 200, x: wa.x + wa.width - 430, y: wa.y + wa.height - 210,
      frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, show: false,
      webPreferences: {
        preload: path.join(__dirname, 'alert-preload.js'), contextIsolation: true, sandbox: true,
      },
    });
    alertWin.loadFile(path.join(__dirname, 'renderer', 'alert.html'));
    alertWin.webContents.on('did-finish-load', () => { alertReady = true; sendAlerts(); alertWin.showInactive(); });
    alertWin.on('closed', () => { alertWin = null; alertReady = false; });
  } else if (alertReady) sendAlerts();
}

function sendAlerts() {
  alertWin?.webContents.send('alerts', {
    snoozeMinutes: cfg.snoozeMinutes,
    ui: cfg.ui,
    alerts: alerts.map(({ id, title, body, items, snoozable }) => ({
      id, title, body, snoozable, items: items.map(({ id, key, summary }) => ({ id, key, summary })),
    })),
  });
}

ipcMain.on('alert:resize', (_e, h) => {
  if (!alertWin || alertWin.isDestroyed()) return;
  const wa = screen.getPrimaryDisplay().workArea, height = Math.min(Math.max(Math.round(h), 100), 600);
  alertWin.setBounds({ x: wa.x + wa.width - 430, y: wa.y + wa.height - height - 10, width: 420, height });
});

ipcMain.handle('alert:act', async (_e, { type, id, itemId }) => {
  const a = alerts.find(x => x.id === id);
  if (!a) return;
  const it = a.items.find(x => x.id === itemId);
  const drop = () => { alerts = alerts.filter(x => x !== a); };
  if (a.hids?.length) history.read(a.hids); // đã xử lý trên popup thì coi như đã đọc
  if (type === 'snooze') {
    a.keys.forEach(k => memo.set(k, Date.now() + cfg.snoozeMinutes * 60e3));
    saveMemo();
    drop();
  } else if (type === 'dismiss') drop();
  else if (type === 'openApp') { openAlertInApp(a); drop(); }
  else if (type === 'openItem' && it) openTaskInApp(it, a.tag); // mở màn chi tiết ngay trong app
  else if (type === 'doneItem' && it) {
    await client().complete(it.id, cfg.doneState).catch(() => {});
    a.items = a.items.filter(x => x !== it);
    if (!a.items.length) drop();
    refresh({ silent: true });
  }
  syncAlertWin();
});

// ---- làm mới dữ liệu + kiểm tra điều kiện nhắc ----
const push = () => win && !win.isDestroyed() && win.webContents.send('tasks:update', cache);

async function runChecks(c, tasks, { full = false } = {}) {
  const now = new Date();
  if (!me) me = await c.me().catch(() => null);
  let mentions = null;
  let testing = null, departed = null, watched = null, carry = [];
  if (cfg.notifyEvents) {
    // truy vấn phụ chỉ chạy mỗi SECONDARY_MS (hoặc khi bấm "Kiểm tra ngay"); lượt bỏ qua thì giữ nguyên mốc cũ
    const secondary = full || Date.now() - secondaryAt >= SECONDARY_MS - 5e3; // trừ 5s để lượt 30s không bị trượt sang 90s
    if (secondary) secondaryAt = Date.now();
    const open = new Set(tasks.map(t => t.key)), gone = (seen?.assigned || []).filter(k => !open.has(k));
    if (secondary) {
      mentions = await c.queryTasks('mentions: me #Unresolved').catch(() => null);
      if (cfg.notifyTesting !== false) testing = await c.queryTasks('{QA phụ trách}: me #Testing #Unresolved').then(l => l.filter(t => /^testing$/i.test(t.state))).catch(() => null); // lọc lại theo trạng thái cho chắc
      if (cfg.notifyState !== false || cfg.notifyComment !== false) {
        watched = await Promise.all(['reporter: me #Unresolved', '{QA phụ trách}: me #Unresolved'].map(q => c.queryTasks(q))).then(([a, b]) => [...new Map([...a, ...b].map(t => [t.key, t])).values()].filter(t => !open.has(t.key))).catch(() => null); // người báo cáo hoặc QA phụ trách
        if (watched) for (const k of Object.keys(seen?.watch || {})) if (!open.has(k) && !watched.some(t => t.key === k) && !gone.includes(k)) gone.push(k);
      }
    }
    if (gone.length && cfg.notifyState !== false) {
      const ask = gone.slice(0, 30);
      departed = await c.queryTasks('issue id: ' + ask.join(', ')).catch(() => null);
      carry = departed ? gone.slice(30) : gone; // tra cứu lỗi (hoặc còn dư) thì giữ mốc để thử lại lượt sau, không làm mất thông báo
    }
  }
  const list = evaluate({ cfg, tasks, memo, now });
  log.info('check', `Kiểm tra: ${tasks.length} task đang mở, ${mentions ? mentions.length : '-'} mention, ${list.length} cảnh báo định kỳ`, { alerts: list.map(a => a.title) });
  if (cfg.notifyEvents) {
    const r = diffEvents({ tasks, mentions, testing, watched, departed, carry, seen, me: me?.login, cfg });
    seen = r.seen;
    saveJson('seen.json', seen);
    if (watched) watchIds = watched.map(t => t.id);
    r.alerts.forEach(a => { a.at = Date.now(); });
    await addCommentSnippets(c, r.alerts);
    // ghi từng sự kiện ngay (kể cả ngoài giờ, khi popup còn phải chờ) để tab Thông báo luôn đủ
    r.alerts.forEach(a => { a.hids = [history.add(a)]; });
    log.info('check', `Sự kiện mới: ${r.alerts.length}`, { alerts: r.alerts.map(a => a.title + ' | ' + a.body.split('\n')[0]) });
    // sự kiện ngoài giờ làm việc (hoặc đang nghỉ phép) thì gom lại, báo khi vào giờ làm việc kế tiếp
    if (cfg.eventsOnlyWorkHours && (!R.inWorkTime(now.getTime()) || R.onLeave(cfg, now.getTime()))) pendingEvents.push(...r.alerts);
    else { list.push(...digest([...pendingEvents, ...r.alerts])); pendingEvents = []; }
    savePending();
  }
  list.forEach(a => { log.info('alert', 'Phát thông báo: ' + a.title); fire(a); });
  saveMemo();
  live?.sync(); // danh sách việc theo dõi có thể vừa đổi
}

// Nếu tên field hạn chót đang cấu hình không tồn tại, tự chọn field ngày/giờ có tên giống due/hạn/deadline và lưu lại.
async function ensureDueField(c) {
  if (dueChecked) return;
  try {
    const fields = await c.dateFields();
    // dateFields liệt kê mọi field ngày của máy chủ (kể cả field không dự án nào dùng, vd. "Due Date" mặc định của YouTrack),
    // nên chỉ coi tên đang cấu hình là đúng khi field đó thật sự có trong task của mình; không thì chọn field hạn chót đang được dùng.
    const used = new Set((await c.req('/issues', { query: { query: 'for: me or reporter: me', fields: 'customFields(name)', $top: 30 } })).flatMap(i => (i.customFields || []).map(f => f.name)));
    const live = fields.filter(n => used.has(n));
    const ok = fields.includes(cfg.dueField) && (used.has(cfg.dueField) || !live.length);
    if (fields.length && !ok) {
      const dueLike = n => /due|hạn|han|deadline/i.test(n);
      const guess = live.find(dueLike) || fields.find(dueLike);
      if (guess && guess !== cfg.dueField) { cfg.dueField = c.dueField = guess; store.save(cfg); }
    }
    dueChecked = true;
  } catch { /* không đọc được danh sách field: giữ nguyên cấu hình */ }
}

// Sau thao tác của chính mình (đổi hạn/trạng thái…), cập nhật mốc để không tự báo "hạn bị đổi" / "bị mở lại" cho thay đổi của mình
function syncSeen(tasks, touchedId) {
  if (!seen?.meta || !touchedId) return; // chỉ đúng task vừa thao tác; các task khác thay đổi bởi người khác vẫn phải báo
  for (const t of tasks) if (t.id === touchedId && seen.meta[t.key]) seen.meta[t.key] = { state: t.state, due: t.due ?? null, reopen: t.reopen || 0 };
  saveJson('seen.json', seen);
}

async function refresh({ silent = false, touched = null, full = false } = {}) {
  sweepAlerts();
  if (!configured()) {
    cache = { tasks: [], error: tr('error.notConfigured'), at: Date.now() };
    push();
    return cache;
  }
  try {
    const c = client();
    await ensureDueField(c);
    log.info('refresh', `Làm mới (${silent ? 'im lặng' : 'có kiểm tra thông báo'})`);
    const tasks = await c.myTasks();
    if (connAlerted) fire({ title: tr('notify.connBackTitle'), body: tr('notify.connBackBody'), tag: 'conn', keys: [], items: [], snoozable: false });
    failCount = 0; connAlerted = false;
    cache = { tasks, error: null, at: Date.now() };
    live?.sync();
    if (!silent) await runChecks(c, tasks, { full });
    else syncSeen(tasks, touched);
  } catch (e) {
    log.error('refresh', 'Làm mới lỗi: ' + e.message);
    cache = { ...cache, error: e.message, at: Date.now() }; // giữ dữ liệu cũ, không báo "chưa có task" khi lỗi mạng
    // lỗi liên tục thì báo, kẻo người dùng tưởng app vẫn đang canh cảnh báo KI
    if (++failCount >= 3 && !connAlerted) {
      connAlerted = true;
      fire({ title: tr('notify.connLostTitle'), tag: 'conn', keys: [], items: [], snoozable: false,
        body: /401|403|unauthori[sz]ed|invalid_token/i.test(e.message) ? tr('notify.connAuthBody') : tr('notify.connLostBody', String(e.message).slice(0, 120)) });
    }
  }
  paintTip();
  push();
  return cache;
}

function paintTip() {
  const over = cache.tasks.filter(t => t.due != null && deadlineOf(t.due) < Date.now()).length;
  tray?.setToolTip(tr('tray.tooltip', cache.tasks.length) + (over ? tr('tray.tooltipOverdue', over) : ''));
}

function setLang(lang) {
  const was = I18n.lang();
  I18n.set(lang);
  if (I18n.lang() === was) return;
  paintTrayMenu();
  paintTip();
  if (cache.error) refresh({ silent: true }); // câu báo lỗi đang giữ là của ngôn ngữ cũ
}

function paintTrayMenu() {
  tray?.setContextMenu(Menu.buildFromTemplate([
    { label: tr('tray.open'), click: showWindow },
    { label: tr('tray.check'), click: () => refresh({ full: true }) },
    { type: 'separator' },
    { label: tr('tray.quit'), click: () => { quitting = true; app.quit(); } },
  ]));
}

function schedule() {
  clearInterval(timerHandle);
  timerHandle = setInterval(() => refresh(), POLL_MS); // web YouTrack không đẩy "việc mới được giao" qua SSE nên app hỏi lại mỗi 30 giây
}

function publicCfg() {
  const { tokenEnc, ...rest } = cfg;
  return { ...rest, hasToken: !!tokenEnc };
}

// ---- IPC ----
ipcMain.handle('settings:get', () => publicCfg());
ipcMain.handle('settings:save', async (_e, input) => {
  const { token, hasToken, ...rest } = input;
  cfg = { ...cfg, ...rest };
  log.setEnabled(cfg.debugLog);
  if (token) store.setToken(cfg, token);
  store.save(cfg);
  me = null; statesCache = null; projStatesCache.clear(); dueChecked = false;
  setAutoStart(!!cfg.autoStart);
  schedule();
  live?.restart();
  await refresh({ silent: true });
  return publicCfg();
});
ipcMain.handle('settings:test', async (_e, input) => {
  const c = new YouTrack({ baseUrl: input.baseUrl, token: input.token || store.getToken(cfg), dueField: input.dueField });
  const u = await c.me();
  let msg = tr('settings.testOk', u.fullName, u.login);
  try {
    const fields = await c.dateFields();
    msg += ' ' + (fields.includes(input.dueField)
      ? tr('settings.testDueOk', input.dueField)
      : tr('settings.testDueMissing', input.dueField, fields.join(', ') || tr('settings.testNoFields')));
  } catch {}
  return msg;
});
ipcMain.handle('tasks:get', () => cache);
ipcMain.handle('tasks:refresh', () => refresh({ silent: true }));
ipcMain.handle('tasks:query', (_e, q) => client().queryTasks(q));
ipcMain.handle('board:list', () => client().boards());
ipcMain.handle('board:tasks', (_e, projects) => client().boardTasks(projects));
ipcMain.handle('tasks:done', async (_e, id) => { await client().complete(id, cfg.doneState); return refresh({ silent: true, touched: id }); });
ipcMain.handle('tasks:setDue', async (_e, id, date) => { await client().setDue(id, date); return refresh({ silent: true, touched: id }); });
const projStatesCache = new Map(); // dự án -> danh sách trạng thái hợp lệ
ipcMain.handle('tasks:states', async (_e, id, project) => {
  if (!projStatesCache.has(project)) projStatesCache.set(project, await client().issueStates(id));
  return projStatesCache.get(project);
});
ipcMain.handle('tasks:setState', async (_e, id, state) => { await client().setState(id, state); return refresh({ silent: true, touched: id }); });
ipcMain.handle('tasks:create', async (_e, data) => {
  const before = new Set(cache.tasks.map(t => t.key));
  // Hẹn giờ đổi trạng thái chọn ngay lúc tạo: thêm khi đã có task, kể cả khi bước sau (đính kèm…) bị lỗi
  const addSchedule = issue => {
    const sc = data.schedule;
    if (!sc || !issue) return;
    try {
      scheduler.add({ task: { id: issue.id, key: issue.idReadable, summary: data.summary, project: sc.project }, at: sc.at, state: sc.state });
    } catch (e) { throw new Error(tr('error.createdBut', issue.idReadable, tr('error.schedule', e.message === 'past' ? tr('sched.errPast') : e.message))); }
  };
  try {
    let issue;
    try { issue = await client().createTask(data); } catch (e) { addSchedule(e.issue); throw e; }
    addSchedule(issue);
  } finally {
    await refresh({ silent: true }); // task có thể đã tạo dù bước sau lỗi
    // việc do chính mình vừa tạo trong app thì không báo "được giao việc mới"
    if (seen?.assigned) { seen.assigned.push(...cache.tasks.map(t => t.key).filter(k => !before.has(k))); saveJson('seen.json', seen); }
  }
  return cache;
});
ipcMain.on('ui:lang', e => { e.returnValue = I18n.lang(); });
ipcMain.handle('ui:save', (_e, ui) => { cfg.ui = { ...cfg.ui, ...ui }; store.save(cfg); setLang(cfg.ui.lang); if (alertWin && !alertWin.isDestroyed() && alertReady) sendAlerts(); return cfg.ui; });
ipcMain.handle('update:state', () => ({ ...updater.getState(), auto: updater.isAuto(), needsPassword: updater.needsPassword() }));
ipcMain.handle('update:history', () => updater.history());
ipcMain.handle('update:check', () => updater.check());
ipcMain.handle('update:install', () => updater.install());
ipcMain.handle('update:download', () => updater.openDownload());
// ---- Dữ liệu: dung lượng, dọn rác, chuyển thư mục ----
const clearCaches = async () => { const ses = session.defaultSession; await ses.clearCache(); await ses.clearCodeCaches({}); };
const dataInfo = () => { const p = hk.readPointer(DEFAULT_DATA_DIR); return { dir: DATA_DIR, defaultDir: DEFAULT_DATA_DIR, isDefault: DATA_DIR === DEFAULT_DATA_DIR, usage: hk.usage(DATA_DIR), error: p.error || '', failedTarget: p.failedTarget || '' }; };
ipcMain.handle('avatar:set', async (_e, opts) => {
  const who = me || (me = await client().me());
  await client().setAvatar(who.id, opts || {});
  me = null; // lấy lại để có avatarUrl mới
  return true;
});
ipcMain.handle('data:info', () => dataInfo());
ipcMain.handle('data:clean', async () => { const r = await hk.cleanNow(DATA_DIR, { clearCaches }); return { freed: r.freed, ...dataInfo() }; });
ipcMain.handle('data:open', () => shell.openPath(DATA_DIR));
// Bước 1: chọn thư mục đích và kiểm tra; chưa đổi gì. Trả về { target } hoặc { error }.
ipcMain.handle('data:pick', async (_e, toDefault) => {
  let target = DEFAULT_DATA_DIR;
  if (!toDefault) {
    const r = await dialog.showOpenDialog(win, { title: tr('data.pickDialog'), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    target = hk.targetFor(r.filePaths[0]);
  }
  const bad = hk.checkTarget(DATA_DIR, target, DEFAULT_DATA_DIR);
  return bad ? { error: bad, target } : { target };
});
// Bước 2: giao diện đã xác nhận → ghi yêu cầu chuyển rồi khởi động lại; việc chép diễn ra lúc khởi động khi chưa có file nào bị khóa.
ipcMain.handle('data:apply', (_e, target) => {
  if (typeof target !== 'string' || !path.isAbsolute(target)) throw new Error('target');
  hk.requestMove(DEFAULT_DATA_DIR, target);
  quitting = true;
  app.relaunch();
  app.exit(0);
});
ipcMain.handle('log:info', () => ({ enabled: log.isEnabled(), dir: log.dir(), files: log.files().length, bytes: log.size() }));
ipcMain.handle('log:export', async () => {
  const r = await dialog.showSaveDialog(win, { title: tr('log.saveDialog'), defaultPath: `youtrack-desktop-log-${new Date().toLocaleDateString('sv-SE')}.txt`, filters: [{ name: 'Log', extensions: ['txt', 'log'] }] });
  if (r.canceled || !r.filePath) return null;
  log.exportTo(r.filePath);
  return r.filePath;
});
ipcMain.handle('log:open', () => shell.openPath(log.dir()));
ipcMain.handle('log:clear', () => { log.clear(); return true; });
ipcMain.on('log:client', (_e, level, msg) => (level === 'error' ? log.error : log.info)('ui', String(msg).slice(0, 2000)));
ipcMain.handle('file:image', (_e, url) => client().fetchFile(url));
ipcMain.handle('file:text', (_e, url) => client().fetchText(url));
// Ảnh đang xem: menu chuột phải, sao chép, lưu ra file. Ảnh đã được giao diện tải sẵn dạng data URL.
ipcMain.handle('image:menu', e => new Promise(done => {
  let picked = null;
  Menu.buildFromTemplate([
    { label: tr('image.copy'), click: () => { picked = 'copy'; } },
    { label: tr('image.save'), click: () => { picked = 'save'; } },
  ]).popup({ window: BrowserWindow.fromWebContents(e.sender), callback: () => setImmediate(() => done(picked)) });
}));
ipcMain.handle('image:copy', (_e, png) => {
  const img = nativeImage.createFromDataURL(String(png));
  if (img.isEmpty()) throw new Error(tr('image.copyFailed'));
  clipboard.writeImage(img);
});
ipcMain.handle('image:save', async (e, url, name) => {
  const m = /^data:image\/([\w.+-]+);base64,(.*)$/.exec(String(url));
  if (!m) throw new Error(tr('image.saveFailed'));
  const ext = { jpeg: 'jpg', 'svg+xml': 'svg' }[m[1]] || m[1];
  const base = path.basename(String(name || '')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\.(png|jpe?g|gif|webp|bmp|svg)$/i, '') || 'image';
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { title: tr('image.save'), defaultPath: path.join(app.getPath('downloads'), base + '.' + ext), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, Buffer.from(m[2], 'base64'));
  return r.filePath;
});
ipcMain.handle('tasks:detail', (_e, id) => client().detail(id));
ipcMain.handle('tasks:history', (_e, id) => client().history(id));
ipcMain.handle('tasks:comment', (_e, id, text) => client().addComment(id, text));
ipcMain.handle('tasks:attach', async (_e, id, file) => { const r = await client().uploadAttachment(id, file); return (Array.isArray(r) ? r[0] : r)?.name; });
ipcMain.handle('comment:update', (_e, id, cid, text) => client().updateComment(id, cid, text));
ipcMain.handle('comment:delete', (_e, id, cid) => client().deleteComment(id, cid));
ipcMain.handle('comment:react', (_e, id, cid, emoji) => client().addReaction(id, cid, emoji));
ipcMain.handle('comment:unreact', (_e, id, cid, rid) => client().removeReaction(id, cid, rid));
ipcMain.handle('projects:list', () => client().projects());
ipcMain.handle('projects:info', () => client().projectsInfo());
ipcMain.handle('projects:count', async (_e, key) => {
  const c = client();
  const [open, over, mine] = await Promise.all([
    c.countIssues(`project: {${key}} #Unresolved`), c.countIssues(`project: {${key}} #Unresolved {Tình trạng hạn}: {Quá hạn}`), c.countIssues(`project: {${key}} for: me #Unresolved`),
  ]);
  return { open, over, mine };
});
ipcMain.handle('projects:create', (_e, data) => client().createProject(data));
ipcMain.handle('projects:templates', () => client().projectTemplates());
ipcMain.handle('projects:update', (_e, id, data) => client().updateProject(id, data));
ipcMain.handle('projects:addMember', (_e, id, uid) => client().addMember(id, uid));
ipcMain.handle('projects:removeMember', (_e, id, uid) => client().removeMember(id, uid));
ipcMain.handle('projects:users', () => client().listUsers());
ipcMain.handle('projects:requirements', (_e, id) => client().requirements(id).catch(e => { log.error('requirements', e.message); return null; }));
ipcMain.handle('projects:template', (_e, id) => client().draftTemplate(id).catch(() => ''));
ipcMain.handle('projects:fields', (_e, id) => client().projectFields(id));
ipcMain.handle('me:get', async () => { if (!me) me = await client().me(); return me; });
ipcMain.handle('notifs:get', () => history.list());
ipcMain.handle('notifs:read', (_e, ids) => history.read(ids));
ipcMain.handle('notifs:clear', () => history.clear());
ipcMain.handle('sched:list', () => scheduler.list());
ipcMain.handle('sched:add', (_e, d) => scheduler.add({ task: { id: d.taskId, key: d.key, summary: d.summary, project: d.project }, at: d.at, state: d.state }));
ipcMain.handle('sched:edit', (_e, id, d) => scheduler.update(id, { task: { id: d.taskId, key: d.key, summary: d.summary, project: d.project }, at: d.at, state: d.state }));
ipcMain.handle('sched:remove', (_e, id) => scheduler.remove(id));
ipcMain.handle('sched:clearDone', () => scheduler.clearFinished());
ipcMain.handle('states:list', async () => {
  if (!statesCache) statesCache = await client().states().catch(() => []);
  return statesCache;
});
ipcMain.handle('open:url', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });

app.on('second-instance', showWindow);
app.on('before-quit', () => { quitting = true; });
app.on('activate', showWindow); // macOS: bấm icon trên Dock thì mở lại cửa sổ
app.on('window-all-closed', () => {});

// Dọn tự động: log quá hạn/quá dung lượng, cache Chromium vượt giới hạn; cắt bớt mốc của task không còn theo dõi
async function sweepData() {
  if (cfg.autoCleanup === false) return;
  try {
    if (seen) { seen = hk.trimState(seen); saveJson('seen.json', seen); }
    const r = await hk.sweep(DATA_DIR, { cacheLimitMB: cfg.cacheLimitMB || 150, clearCaches });
    if (r.freedLogs || r.freedCache) log.info('cleanup', 'Đã dọn', { freedLogs: r.freedLogs, freedCache: r.freedCache });
  } catch (e) { log.warn('cleanup', 'Dọn dữ liệu lỗi: ' + e.message); }
}

app.whenReady().then(async () => {
  cfg = store.load();
  I18n.set(cfg.ui?.lang);
  log.init(app.getPath('userData'), cfg.debugLog);
  process.on('uncaughtException', e => log.error('main', 'uncaughtException: ' + (e.stack || e.message)));
  process.on('unhandledRejection', e => log.error('main', 'unhandledRejection: ' + (e?.stack || e)));
  seen = loadJson('seen.json', null);
  history = createHistory({
    list: loadJson('notifs.json', []), save: l => saveJson('notifs.json', l),
    onChange: l => win && !win.isDestroyed() && win.webContents.send('notifs:update', l),
  });
  scheduler = createScheduler({
    list: loadJson('schedules.json', []), save: l => saveJson('schedules.json', l), run: runSchedule, onFinish: notifyScheduleResult,
    onChange: l => win && !win.isDestroyed() && win.webContents.send('sched:update', l),
  });
  pendingEvents = loadJson('pending.json', []).filter(a => !a.at || Date.now() - a.at < PENDING_KEEP_MS);
  for (const [k, v] of loadJson('memo.json', [])) memo.set(k, v);
  createWindow();
  sweepData();
  setInterval(sweepData, 6 * 3600e3); // dọn định kỳ để app chạy nhiều ngày không phình to
  updater.init({
    sendState: s => win && !win.isDestroyed() && win.webContents.send('update:state', s),
    beforeInstall: () => { quitting = true; },
    getCfg: () => cfg,
  });
  tray = new Tray(icon().resize({ width: 16, height: 16 }));
  paintTrayMenu();
  tray.on('click', showWindow);
  schedule();
  setInterval(() => { if (configured()) scheduler.tick().catch(e => log.error('schedule', e.message)); }, 15e3); // kiểm tra hẹn giờ mỗi 15 giây
  live = new Live({ getClient: client, getIds: () => [...new Set([...cache.tasks.map(t => t.id), ...watchIds])], onChange: () => configured() && refresh({ full: true }) });
  await refresh();
  if (configured()) scheduler.tick().catch(e => log.error('schedule', e.message)); // hẹn giờ đã quá hạn lúc app tắt thì xử lý ngay
});
