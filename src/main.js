const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage, screen, dialog } = require('electron');
const log = require('./logger');
const updater = require('./updater');
const path = require('path');
const fs = require('fs');
const store = require('./store');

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
const R = require('./rules');
const I18n = require('./i18n');
const { tr } = I18n;

app.setAppUserModelId('com.company.youtrack-desktop');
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
let pendingEvents = []; // sự kiện xảy ra ngoài giờ làm việc, chờ báo
let seen = null;   // ảnh chụp để phát hiện task/comment/mention mới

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

function fire(a) {
  a.id = ++alertSeq;
  alerts = alerts.filter(x => x.tag !== a.tag); // cảnh báo cùng loại thì thay bản cũ
  alerts.push(a);
  syncAlertWin();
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
  if (type === 'snooze') {
    a.keys.forEach(k => memo.set(k, Date.now() + cfg.snoozeMinutes * 60e3));
    drop();
  } else if (type === 'dismiss') drop();
  else if (type === 'openApp') { showWindow(); drop(); }
  else if (type === 'openItem' && it) shell.openExternal(it.url);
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

async function runChecks(c, tasks) {
  const now = new Date();
  if (!me) me = await c.me().catch(() => null);
  let mentions = null;
  let testing = null, departed = null, watched = null;
  if (cfg.notifyEvents) {
    mentions = await c.queryTasks('mentions: me #Unresolved').catch(() => null);
    if (cfg.notifyTesting !== false) testing = await c.queryTasks('{QA phụ trách}: me #Testing #Unresolved').then(l => l.filter(t => /^testing$/i.test(t.state))).catch(() => null); // lọc lại theo trạng thái cho chắc
    const open = new Set(tasks.map(t => t.key)), gone = (seen?.assigned || []).filter(k => !open.has(k)).slice(0, 30);
    if (cfg.notifyState !== false) {
      watched = await Promise.all(['reporter: me #Unresolved', '{QA phụ trách}: me #Unresolved'].map(q => c.queryTasks(q))).then(([a, b]) => [...new Map([...a, ...b].map(t => [t.key, t])).values()].filter(t => !open.has(t.key))).catch(() => null); // người báo cáo hoặc QA phụ trách
      if (watched) for (const k of Object.keys(seen?.watch || {})) if (!open.has(k) && !watched.some(t => t.key === k) && !gone.includes(k)) gone.push(k);
    }
    if (gone.length && cfg.notifyState !== false) departed = await c.queryTasks('issue id: ' + gone.join(', ')).catch(() => null);
  }
  const list = evaluate({ cfg, tasks, memo, now });
  log.info('check', `Kiểm tra: ${tasks.length} task đang mở, ${mentions ? mentions.length : '-'} mention, ${list.length} cảnh báo định kỳ`, { alerts: list.map(a => a.title) });
  if (cfg.notifyEvents) {
    const r = diffEvents({ tasks, mentions, testing, watched, departed, seen, me: me?.login, cfg });
    seen = r.seen;
    saveJson('seen.json', seen);
    log.info('check', `Sự kiện mới: ${r.alerts.length}`, { alerts: r.alerts.map(a => a.title + ' | ' + a.body.split('\n')[0]) });
    // sự kiện ngoài giờ làm việc (hoặc đang nghỉ phép) thì gom lại, báo khi vào giờ làm việc kế tiếp
    if (cfg.eventsOnlyWorkHours && (!R.inWorkTime(now.getTime()) || R.onLeave(cfg, now.getTime()))) pendingEvents.push(...r.alerts);
    else { list.push(...pendingEvents, ...r.alerts); pendingEvents = []; }
  }
  list.forEach(a => { log.info('alert', 'Phát thông báo: ' + a.title); fire(a); });
}

// Nếu tên field hạn chót đang cấu hình không tồn tại, tự chọn field ngày/giờ có tên giống due/hạn/deadline và lưu lại.
async function ensureDueField(c) {
  if (dueChecked) return;
  try {
    const fields = await c.dateFields();
    if (fields.length && !fields.includes(cfg.dueField)) {
      const guess = fields.find(n => /due|hạn|han|deadline/i.test(n));
      if (guess) { cfg.dueField = c.dueField = guess; store.save(cfg); }
    }
    dueChecked = true;
  } catch { /* không đọc được danh sách field: giữ nguyên cấu hình */ }
}

// Sau thao tác của chính mình (đổi hạn/trạng thái…), cập nhật mốc để không tự báo "hạn bị đổi" / "bị mở lại" cho thay đổi của mình
function syncSeen(tasks) {
  if (!seen?.meta) return;
  for (const t of tasks) if (seen.meta[t.key]) seen.meta[t.key] = { state: t.state, due: t.due ?? null, reopen: t.reopen || 0 };
  saveJson('seen.json', seen);
}

async function refresh({ silent = false } = {}) {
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
    cache = { tasks, error: null, at: Date.now() };
    live?.sync();
    if (!silent) await runChecks(c, tasks);
    else syncSeen(tasks);
  } catch (e) {
    log.error('refresh', 'Làm mới lỗi: ' + e.message);
    cache = { ...cache, error: e.message, at: Date.now() }; // giữ dữ liệu cũ, không báo "chưa có task" khi lỗi mạng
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
    { label: tr('tray.check'), click: () => refresh() },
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
  app.setLoginItemSettings({ openAtLogin: !!cfg.autoStart });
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
ipcMain.handle('tasks:done', async (_e, id) => { await client().complete(id, cfg.doneState); return refresh({ silent: true }); });
ipcMain.handle('tasks:setDue', async (_e, id, date) => { await client().setDue(id, date); return refresh({ silent: true }); });
const projStatesCache = new Map(); // dự án -> danh sách trạng thái hợp lệ
ipcMain.handle('tasks:states', async (_e, id, project) => {
  if (!projStatesCache.has(project)) projStatesCache.set(project, await client().issueStates(id));
  return projStatesCache.get(project);
});
ipcMain.handle('tasks:setState', async (_e, id, state) => { await client().setState(id, state); return refresh({ silent: true }); });
ipcMain.handle('tasks:create', async (_e, data) => {
  const before = new Set(cache.tasks.map(t => t.key));
  try { await client().createTask(data); } finally {
    await refresh({ silent: true }); // task có thể đã tạo dù bước sau lỗi
    // việc do chính mình vừa tạo trong app thì không báo "được giao việc mới"
    if (seen?.assigned) { seen.assigned.push(...cache.tasks.map(t => t.key).filter(k => !before.has(k))); saveJson('seen.json', seen); }
  }
  return cache;
});
ipcMain.on('ui:lang', e => { e.returnValue = I18n.lang(); });
ipcMain.handle('ui:save', (_e, ui) => { cfg.ui = { ...cfg.ui, ...ui }; store.save(cfg); setLang(cfg.ui.lang); if (alertWin && !alertWin.isDestroyed() && alertReady) sendAlerts(); return cfg.ui; });
ipcMain.handle('update:state', () => ({ ...updater.getState(), auto: updater.isAuto() }));
ipcMain.handle('update:check', () => updater.check());
ipcMain.handle('update:install', () => updater.install());
ipcMain.handle('update:download', () => updater.openDownload());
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
ipcMain.handle('tasks:detail', (_e, id) => client().detail(id));
ipcMain.handle('tasks:comment', (_e, id, text) => client().addComment(id, text));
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
ipcMain.handle('states:list', async () => {
  if (!statesCache) statesCache = await client().states().catch(() => []);
  return statesCache;
});
ipcMain.handle('open:url', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });

app.on('second-instance', showWindow);
app.on('before-quit', () => { quitting = true; });
app.on('activate', showWindow); // macOS: bấm icon trên Dock thì mở lại cửa sổ
app.on('window-all-closed', () => {});

app.whenReady().then(async () => {
  cfg = store.load();
  I18n.set(cfg.ui?.lang);
  log.init(app.getPath('userData'), cfg.debugLog);
  process.on('uncaughtException', e => log.error('main', 'uncaughtException: ' + (e.stack || e.message)));
  process.on('unhandledRejection', e => log.error('main', 'unhandledRejection: ' + (e?.stack || e)));
  seen = loadJson('seen.json', null);
  createWindow();
  updater.init({
    sendState: s => win && !win.isDestroyed() && win.webContents.send('update:state', s),
    beforeInstall: () => { quitting = true; },
    getCfg: () => cfg,
  });
  tray = new Tray(icon().resize({ width: 16, height: 16 }));
  paintTrayMenu();
  tray.on('click', showWindow);
  schedule();
  live = new Live({ getClient: client, getIds: () => cache.tasks.map(t => t.id), onChange: () => configured() && refresh() });
  await refresh();
});
