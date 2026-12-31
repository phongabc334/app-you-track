const { tr } = I18n;
I18n.set(api.lang);
I18n.apply(document.body); // điền chữ cho các thẻ data-i18n trong index.html
document.documentElement.lang = I18n.lang();
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let data = { tasks: [], error: null }, settings = {};
let myLogin = null;
api.getMe().then(m => { myLogin = m?.login; render(); }).catch(() => {});
let projView = null; // đang xem toàn bộ task của một dự án (từ tab Dự án)
let filter = 'all', source = 'mine', viewTasks = [], viewError = null, states = [], detailId = null;

// YouTrack đôi khi trả lỗi dạng HTML-escaped (&aacute;…) -> giải mã bằng textarea (không thực thi script)
const decode = t => { const x = document.createElement('textarea'); x.innerHTML = t; return x.value; };
const clean = e => decode(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

// Field kiểu date: 00:00 UTC -> hạn chót là cuối ngày; field có giờ -> đúng thời điểm đó (giống deadlineOf ở main)
const dateOnly = ms => ms % 864e5 === 0;
const deadline = ms => { if (!dateOnly(ms)) return ms; const d = new Date(ms); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59).getTime(); };
const p2 = n => String(n).padStart(2, '0');
const dueStr = ms => { if (dateOnly(ms)) return new Date(ms).toISOString().slice(0, 10); const d = new Date(ms); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
// Sắp đến hạn = còn dưới N giờ LÀM VIỆC (bỏ cuối tuần, nghỉ trưa, ngoài giờ) — giống cách hệ thống tính
const kind = t => {
  if (t.resolved) return 'done'; // đã đóng/hoàn thành: không cảnh báo quá hạn / sắp đến hạn / thiếu hạn
  if (t.due == null) return 'nodue';
  const dl = deadline(t.due), now = Date.now();
  if (dl <= now) return 'over';
  return Rules.workMinutesBetween(now, dl) < (settings.warnWorkHours || 8) * 60 ? 'soon' : 'ok';
};
// ---- Đếm ngược: còn lại / đã quá bao lâu (giờ đồng hồ); tự cập nhật mọi phần tử có data-until ----
function remainText(ms) {
  const left = ms - Date.now(), m = left > 0 ? Math.ceil(left / 60e3) : Math.floor(-left / 60e3);
  const span = m < 60 ? tr('time.min', m) : m < 1440 ? tr('time.hm', Math.floor(m / 60), m % 60) : tr('time.dh', Math.floor(m / 1440), Math.floor(m % 1440 / 60));
  return left > 0 ? tr('time.left', span) : tr('time.late', span);
}
function paintCountdown(e) {
  const left = Number(e.dataset.until) - Date.now();
  // hẹn giờ đã đến giờ thì đang chờ app đổi, không tính là "quá"
  e.textContent = '⏳ ' + (left <= 0 && e.dataset.sched ? tr('time.now') : remainText(Number(e.dataset.until)));
  e.classList.toggle('late', left <= 0 && !e.dataset.sched);
  e.classList.toggle('near', left > 0 && left <= 30 * 60e3);
}
function countdown(ms, cls = '', sched = false) {
  const e = el('span', 'countdown ' + cls);
  e.dataset.until = ms;
  if (sched) e.dataset.sched = '1';
  paintCountdown(e);
  return e;
}
setInterval(() => document.querySelectorAll('[data-until]').forEach(paintCountdown), 10e3);
const fmtEst = m => (m == null ? '' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : ''));
const dueInput = ms => { if (dateOnly(ms)) return new Date(ms).toISOString().slice(0, 10) + 'T' + Rules.DEFAULT_DUE_TIME; const d = new Date(ms); return dueStr(ms) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };
const WORK_HOURS_TEXT = tr('common.workHours');
const isResolvedName = n => /^(closed|cancelled|done|fixed)$/i.test(n || '');
const isLastWork = t => Rules.countsAsWork(t, settings) && data.tasks.filter(x => Rules.countsAsWork(x, settings)).length === 1;
const lastWorkWarn = t => (isLastWork(t) ? '\n\n' + tr('list.lastTaskWarn') : '');

// ---------- Nguồn dữ liệu (task của tôi / task tôi báo cáo / bộ lọc đã lưu) ----------
const sources = () => [
  { id: 'mine', name: tr('list.sourceMine') },
  { id: 'reported', name: tr('list.sourceReported'), q: 'reporter: me' },
  { id: 'sysover', name: tr('list.sourceOverdue'), q: 'for: me {Tình trạng hạn}: {Quá hạn}' },
  ...(projView ? [{ id: 'proj', name: '📁 ' + projView.name, q: 'project: {' + projView.shortName + '}' }] : []),
  ...(settings.savedQueries || []).map((s, i) => ({ id: 'q' + i, name: '★ ' + s.name, q: s.query, saved: i })),
];
const curSource = () => sources().find(s => s.id === source) || sources()[0];
const currentTasks = () => (source === 'mine' && !$('#showdone').checked ? data.tasks : viewTasks);

function renderSources() {
  const sel = $('#source');
  sel.replaceChildren(...sources().map(s => new Option(s.name, s.id)));
  if (!sources().some(s => s.id === source)) source = 'mine';
  sel.value = source;
  $('#q-del').hidden = curSource().saved == null;
}

async function loadView() {
  viewError = null;
  if (source === 'mine' && !$('#showdone').checked) return;
  try {
    const showDone = $('#showdone').checked, base = source === 'mine' ? 'for: me' : curSource().q;
    viewTasks = await api.queryTasks(base + (showDone ? '' : ' #Unresolved'));
  } catch (e) { viewTasks = []; viewError = clean(e); }
}

async function mutate(fn) {
  try { await fn(); } catch (e) { viewError = clean(e); render(); return; }
  data = await api.getTasks();
  await loadView();
  render();
}

// ---------- Danh sách ----------
function render() {
  const banner = $('#banner'), err = viewError || (source === 'mine' ? data.error : null);
  banner.hidden = !err;
  banner.textContent = err || '';
  $('#status').textContent = data.at ? tr('list.updatedAt', new Date(data.at).toLocaleTimeString(I18n.locale())) : '';

  renderChip();
  const tasks = currentTasks();
  // bộ lọc dự án
  const pf = $('#projfilter'), prev = pf.value;
  const projects = [...new Map(tasks.map(t => [t.project, t.projectName || t.project])).entries()];
  pf.replaceChildren(new Option(tr('list.allProjects'), ''), ...projects.map(([k, n]) => new Option(`${n} (${k})`, k)));
  pf.value = projects.some(([k]) => k === prev) ? prev : '';

  const all = tasks.filter(t => !pf.value || t.project === pf.value).map(t => ({ t, k: kind(t) }));
  const count = f => all.filter(x => f === 'all' || x.k === f).length;
  for (const f of ['all', 'over', 'soon', 'nodue']) $('#c-' + f).textContent = count(f);

  const q = $('#search').value.trim().toLowerCase();
  const rows = all
    .filter(x => (filter === 'all' || x.k === filter) && (!q || (x.t.key + ' ' + x.t.summary).toLowerCase().includes(q)))
    .sort((a, b) => (a.t.due ?? Infinity) - (b.t.due ?? Infinity));

  $('#empty').hidden = rows.length > 0;
  // Hiển thị dạng cây: việc con nằm ngay dưới việc cha (nếu cha cũng đang hiện trong danh sách) và thụt vào
  const byKey = new Map(rows.map(x => [x.t.key, x])), kids = new Map(), roots = [];
  for (const x of rows) {
    const p = (x.t.parentKeys || []).find(pk => byKey.has(pk) && pk !== x.t.key);
    if (p) (kids.get(p) || kids.set(p, []).get(p)).push(x); else roots.push(x);
  }
  const out = [], seenKeys = new Set();
  const walk = (x, depth) => {
    if (seenKeys.has(x.t.key)) return;
    seenKeys.add(x.t.key);
    const li = rowEl(x.t, x.k);
    if (depth) { li.classList.add('child'); li.style.marginLeft = Math.min(depth, 4) * 28 + 'px'; }
    else if (x.t.parentKeys?.length) li.querySelector('.meta')?.append(el('span', 'parentref', ' · ↳ ' + tr('list.childOf', x.t.parentKeys[0]))); // cha không nằm trong danh sách đang xem
    out.push(li);
    (kids.get(x.t.key) || []).forEach(c => walk(c, depth + 1));
  };
  roots.forEach(x => walk(x, 0));
  rows.forEach(x => walk(x, 0)); // phòng vòng cha-con (không có gốc): vẫn hiện đủ
  $('#list').replaceChildren(...out);
}

function renderChip() {
  const chip = $('#kichip');
  chip.hidden = !settings.hasToken;
  if (Rules.onLeave(settings)) { chip.className = 'leave'; chip.textContent = tr('chip.leave'); return; }
  const n = data.tasks.filter(t => Rules.countsAsWork(t, settings)).length, nc = Rules.nextCheck(settings);
  const when = nc ? new Date(nc).toLocaleString(I18n.locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  chip.className = n ? '' : 'warn';
  chip.textContent = n ? tr('chip.ok', n, when) : tr('chip.none', when);
  chip.title = tr('chip.help', settings.checkTimes);
}

// Màu theo trạng thái (màu khai báo trong style.css, [data-tone])
const TONES = [
  ['cancel', /cancel|hủy|won't|duplicate|obsolete/i], ['reopen', /reopen|mở lại/i], ['hold', /hold|block|pause|tạm dừng/i],
  ['test', /test|review|verif|qa|kiểm/i], ['prog', /progress|doing|develop|đang/i], ['done', /closed|done|fixed|resolved|complete|xong|hoàn thành/i], ['new', /new|open|to ?do|submitted|backlog|mới/i],
];
const stateTone = s => (TONES.find(([, re]) => re.test(s || '')) || [isResolvedName(s) ? 'done' : 'new'])[0];

// Trạng thái hợp lệ theo từng dự án (mỗi dự án có bundle State riêng), nạp một lần rồi dùng lại
const projStates = {}, projStatesLoading = new Set();
function loadProjStates(t) {
  if (!t.project || projStates[t.project] || projStatesLoading.has(t.project)) return;
  projStatesLoading.add(t.project);
  api.taskStates(t.id, t.project).then(list => { projStates[t.project] = list; render(); }).catch(() => { projStatesLoading.delete(t.project); });
}

function rowEl(t, k) {
  const li = el('li', 'task ' + (t.resolved ? 'resolved' : k));
  const key = el('span', 'key', t.key);
  key.onclick = () => api.openUrl(t.url);
  const sum = el('div', 'sum');
  const meta = el('div', 'meta', [t.projectName, t.type, t.estMin != null ? 'Est ' + fmtEst(t.estMin) : '', t.priority].filter(Boolean).join(' · '));
  const others = (t.assignees || []).filter(u => u.login !== myLogin);
  if (others.length) meta.append(el('span', 'assignee', ' · ' + tr('list.assignedTo', others.map(u => u.name).join(', '))));
  const miss = Rules.missingKI(t);
  if (miss.length) meta.append(el('span', 'miss', '  ' + tr('list.missingKi', miss.map(n => I18n.field(n)).join(', '))));
  if (!t.resolved && t.due != null) meta.append(' · ', countdown(deadline(t.due)));
  sum.append(el('div', '', t.summary), meta);
  sum.title = tr('list.viewDetail');
  sum.onclick = () => openDetail(t);

  const sel = el('select');
  const own = projStates[t.project] || [], opts = own.includes(t.state) ? own : [t.state, ...own].filter(Boolean); // giữ thứ tự của dự án
  loadProjStates(t);
  sel.replaceChildren(...opts.map(s => { const o = new Option(s, s); o.dataset.tone = stateTone(s); return o; }));
  sel.value = t.state;
  sel.className = 'state';
  sel.dataset.tone = stateTone(t.state);
  sel.title = tr('list.changeState');
  sel.onchange = () => {
    if (isResolvedName(sel.value) && !confirm(tr('list.confirmState', t.key, sel.value) + lastWorkWarn(t))) { sel.value = t.state; return; }
    sel.dataset.tone = stateTone(sel.value);
    mutate(() => api.setState(t.id, sel.value));
  };

  const badge = el('span', 'badge ' + k, k === 'over' ? tr('list.overdue') : k === 'soon' ? tr('list.dueSoon') : k === 'nodue' ? tr('list.noDue') : '');
  const date = Object.assign(document.createElement('input'), { type: 'datetime-local', value: t.due ? dueInput(t.due) : '', title: tr('list.changeDue') });
  date.onchange = () => {
    if (!date.value) { viewError = tr('list.dueRequired'); return render(); }
    const ms = new Date(date.value).getTime();
    if (!Rules.inWorkTime(ms)) { viewError = tr('list.dueNotSaved', WORK_HOURS_TEXT); return render(); }
    if (!confirm(tr('list.confirmDue', t.key))) return render();
    mutate(() => api.setDue(t.id, ms));
  };

  li.append(key, sum, badge, sel, date);
  if (!t.resolved) {
    const done = el('button', '', '✓');
    done.title = tr('list.complete');
    done.onclick = () => confirm(tr('list.confirmComplete', t.key) + lastWorkWarn(t)) && mutate(() => api.markDone(t.id));
    li.append(done);
  }
  return li;
}

// ---------- Chi tiết task ----------
// Ảnh đại diện: có avatarUrl cùng máy chủ YouTrack thì tải về (kèm token, qua tiến trình chính) rồi phủ lên ô chữ cái; không có/không tải được thì giữ chữ cái.
const avatarCache = new Map(); // url -> Promise<data URL | null>
function paintAvatar(node, url) {
  if (!url) return;
  if (!avatarCache.has(url)) {
    avatarCache.set(url, api.fetchImage(url).catch(() => null));
    while (avatarCache.size > 200) avatarCache.delete(avatarCache.keys().next().value);
  }
  avatarCache.get(url).then(src => {
    if (!src) return;
    node.style.backgroundImage = 'url("' + src + '")';
    node.style.backgroundSize = 'cover';
    node.style.backgroundPosition = 'center';
    node.textContent = '';
  });
}
const initials = n => (String(n || '?').trim().split(/\s+/).slice(-2).map(w => w[0]).join('') || '?').toUpperCase();
let meLogin = null, commentEd = null, detailFiles = [], imgCache = new Map();
const IMG_CACHE_MAX = 40;
// Ảnh trong mô tả/comment: tên file đính kèm (hoặc đường dẫn /api/files/… của YouTrack) -> data URL
Ed.setImageResolver(src => {
  let path = null;
  if (/^https?:\/\//.test(src)) { try { const u = new URL(src), b = new URL(settings.baseUrl); if (u.origin === b.origin) path = u.pathname + u.search; } catch { /* bỏ qua */ } }
  else if (src.startsWith('/')) path = src;
  else { const name = decodeURIComponent(src); const f = [...detailFiles].reverse().find(x => x.name === name); path = f?.url || null; }
  if (!path) return null;
  if (!imgCache.has(path)) {
    imgCache.set(path, api.fetchImage(path).catch(() => { imgCache.delete(path); return null; })); // lỗi thì không nhớ, lần sau thử lại
    while (imgCache.size > IMG_CACHE_MAX) imgCache.delete(imgCache.keys().next().value); // ảnh là data URL lớn: giữ tối đa vài chục ảnh gần nhất
  } else { const v = imgCache.get(path); imgCache.delete(path); imgCache.set(path, v); }
  return imgCache.get(path);
});
let detailStack = [], detailCur = null;
const webUrl = key => (settings.baseUrl || '').replace(/\/+$/, '') + '/issue/' + key;
async function openDetail(t, { push = false } = {}) {
  if (push && detailCur) detailStack.push(detailCur);
  else if (!push && !$('#detail').open) detailStack = [];
  detailCur = t;
  detailId = t.id;
  $('#d-back').hidden = !detailStack.length;
  $('#d-back').textContent = detailStack.length ? '← ' + detailStack[detailStack.length - 1].key : '';
  $('#d-web').onclick = () => api.openUrl(webUrl(t.key));
  $('#d-child').onclick = () => startChildTask(t);
  $('#d-title').textContent = `${t.key} — ${t.summary}`;
  $('#d-meta').replaceChildren(el('small', '', tr('common.loading')));
  $('#d-desc').textContent = '';
  shownId = null;
  for (const id of ['#d-comments', '#d-history', '#d-cm-count', '#d-hs-count']) $(id).replaceChildren();
  $('#d-links').replaceChildren();
  $('#d-msg').textContent = '';
  openDSched(t);
  commentEd ||= Ed.createEditor($('#d-comment-box'), { placeholder: tr('detail.commentPlaceholder'), onFiles: addCommentFiles, onSubmit: () => $('#d-comment-form').requestSubmit() });
  $('#d-comment-box .ed-bar').append($('#d-send')); // nút gửi nằm cùng hàng với thanh định dạng
  $('#d-comment-box .ed-sp').before($('#d-attach'));
  $('#d-comment-box').append($('#d-filelist'));
  commentEd.clear();
  commentFiles = [];
  renderCommentFiles();
  if (!$('#detail').open) $('#detail').showModal();
  $('#detail').scrollTop = 0;
  if (!meLogin) meLogin = (await api.getMe().catch(() => null))?.login;
  await loadDetail();
}
// ---- Comment dạng hội thoại: của mình bên phải, người khác bên trái; gộp tin liền nhau, chia theo ngày ----
const FACES = ['#1d4ed8', '#0f766e', '#a21caf', '#b45309', '#be123c', '#4338ca', '#15803d', '#0e7490'];
const colorOf = login => FACES[[...login].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % FACES.length]; // mỗi người một màu cố định
const dayOf = ms => new Date(ms).toDateString();
const dayLabel = ms => (dayOf(ms) === dayOf(Date.now()) ? tr('board.today') : dayOf(ms) === dayOf(Date.now() - 864e5) ? tr('detail.yesterday') : fmtDateTime(ms).slice(0, -6));
function conversation(list) {
  return list.flatMap((c, i) => {
    const p = list[i - 1], sameDay = p && dayOf(p.created) === dayOf(c.created);
    const follow = sameDay && p.author?.login === c.author?.login && c.created - p.created < 5 * 60e3;
    return [...(sameDay ? [] : [el('div', 'cm-day', dayLabel(c.created))]), commentCard(c, follow)];
  });
}
function commentCard(c, follow) {
  const mine = meLogin && c.author?.login === meLogin;
  const name = c.author?.fullName || c.author?.login || '?';
  const box = el('div', 'cm' + (mine ? ' mine' : '') + (follow ? ' follow' : ''));
  const av = el('div', 'av', initials(name));
  av.style.background = colorOf(c.author?.login || name);
  av.title = name;
  paintAvatar(av, c.author?.avatarUrl);
  if (!mine) box.append(av);
  const main = el('div', 'cm-main');
  const head = el('div', 'cm-head');
  const edited = c.updated && c.updated - c.created > 2000;
  if (!mine) head.append(el('b', '', name));
  head.append(el('small', '', fmtDateTime(c.created).slice(-5)));
  const acts = el('span', 'cm-acts');
  const mk = (txt, title, fn) => { const b = el('button', 'icon', txt); b.type = 'button'; b.title = title; b.onclick = fn; acts.append(b); return b; };
  const act = async fn => { try { await fn(); await loadDetail(); } catch (err) { $('#d-msg').textContent = tr('common.error', clean(err)); } };
  mk('↩️', tr('detail.reply'), () => { // trả lời: trích đoạn đầu của comment (dạng trích dẫn) và nhắc tên người viết, rồi đưa con trỏ xuống ô soạn
    const quote = String(c.text || '').trim().split('\n').filter(l => l.trim() && !/^>/.test(l)).join(' ').slice(0, 240);
    const head = '> **' + name + '**: ' + quote + (String(c.text || '').length > quote.length ? '…' : '');
    const cur = commentEd.getMarkdown().trim();
    commentEd.setMarkdown((cur ? cur + '\n\n' : '') + head + '\n\n' + (mine || !c.author?.login ? '' : '@' + c.author.login + ' '));
    $('#d-comment-box').scrollIntoView({ block: 'center', behavior: 'smooth' });
    commentEd.focusEnd();
  });
  mk('😀', tr('detail.addReaction'), ev => Ed.pickEmoji(ev.currentTarget, em => act(() => api.addReaction(detailId, c.id, em))));
  const row = el('div', 'cm-row'), body = el('div', 'md');
  body.title = fmtDateTime(c.created);
  Ed.renderInto(body, c.text);
  if (mine) {
    mk('✏️', tr('detail.editComment'), () => {
      const holder = el('div'), edBox = el('div');
      holder.append(edBox);
      const ed = Ed.createEditor(edBox, { onSubmit: () => save.click() });
      ed.setMarkdown(c.text);
      const bar = el('div', 'actions');
      const save = el('button', 'primary', tr('common.save')), cancel = el('button', '', tr('common.cancel'));
      save.type = cancel.type = 'button';
      save.onclick = () => ed.isEmpty() ? ($('#d-msg').textContent = tr('detail.commentEmpty')) : act(() => api.updateComment(detailId, c.id, ed.getMarkdown()));
      cancel.onclick = () => holder.replaceWith(body);
      bar.append(save, cancel);
      holder.append(bar);
      body.replaceWith(holder);
      ed.focus();
    });
    mk('🗑', tr('detail.deleteComment'), () => confirm(tr('detail.confirmDeleteComment')) && act(() => api.deleteComment(detailId, c.id)));
  }
  row.append(body, acts);
  main.append(head, row);
  if (edited) main.append(el('small', 'cm-edited', tr('detail.edited')));
  // reaction: gom theo emoji
  const groups = new Map();
  for (const r of c.reactions || []) {
    const g = groups.get(r.reaction) || { n: 0, mine: null, who: [] };
    g.n++; g.who.push(r.author?.fullName || r.author?.login);
    if (r.author?.login === meLogin) g.mine = r.id;
    groups.set(r.reaction, g);
  }
  if (groups.size) {
    const rx = el('div', 'rx');
    for (const [em, g] of groups) {
      const b = el('button', 'chip' + (g.mine ? ' mine' : ''), em + ' ' + g.n);
      b.type = 'button';
      b.title = g.who.join(', ');
      b.onclick = () => act(() => (g.mine ? api.removeReaction(detailId, c.id, g.mine) : api.addReaction(detailId, c.id, em)));
      rx.append(b);
    }
    main.append(rx);
  }
  box.append(main);
  return box;
}
// ---- Thông tin task (lưới nhãn / giá trị), thời gian hiển thị dạng ngày giờ ----
const WD = tr('time.weekdays').split(',');
const p2s = n => String(n).padStart(2, '0');
function fmtDateTime(ms) { const d = new Date(ms); return `${WD[d.getDay()]}, ${p2s(d.getDate())}/${p2s(d.getMonth() + 1)}/${d.getFullYear()} ${p2s(d.getHours())}:${p2s(d.getMinutes())}`; }
function fmtDateOnly(ms) { const d = new Date(ms); return `${WD[d.getUTCDay()]}, ${p2s(d.getUTCDate())}/${p2s(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; } // field kiểu date lưu 00:00 UTC
function fieldText(f) {
  const v = f.value, ft = f.projectCustomField?.field?.fieldType?.id || '';
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return null;
  if (typeof v === 'number') return ft === 'date' ? fmtDateOnly(v) : ft === 'date and time' || (v > 9e11 && /hạn|lúc|time|date|ngày/i.test(f.name)) ? fmtDateTime(v) : String(v);
  const one = x => x.fullName || x.name || x.presentation || x.login || (x.minutes != null ? Math.floor(x.minutes / 60) + 'h' + (x.minutes % 60 ? ' ' + (x.minutes % 60) + 'm' : '') : '');
  return Array.isArray(v) ? v.map(one).join(', ') : typeof v === 'object' ? one(v) : String(v);
}
function renderMeta(d) {
  const box = $('#d-meta');
  const cell = (label, text, cls = '') => { const c = el('div', 'f ' + cls); c.append(el('small', '', label), el('div', 'v', text)); return c; };
  const cells = [cell(tr('detail.reporter'), d.reporter?.fullName || '?'), cell(tr('detail.created'), fmtDateTime(d.created)), cell(tr('detail.updated'), fmtDateTime(d.updated))];
  if (d.resolved) cells.push(cell(tr('detail.closed'), fmtDateTime(d.resolved), 'ok'));
  for (const f of d.customFields || []) {
    const t = fieldText(f);
    if (t == null) continue;
    const isDue = /^hạn$|due/i.test(f.name) && typeof f.value === 'number';
    const cls = isDue && !d.resolved && f.value < Date.now() ? 'over' : /^(trạng thái|state)$/i.test(f.name) ? 'state'
      : /^hạn lúc giao$/i.test(f.name) ? 'given' : /^assignee$/i.test(f.name) ? 'who' : '';
    const c = cell(I18n.field(f.name), t, cls);
    if (isDue && !d.resolved) c.append(countdown(deadline(f.value)));
    cells.push(c);
  }
  box.replaceChildren(...cells);
}
// ---- Comment (trái) và lịch sử thay đổi do YouTrack tự ghi (phải) ----
const AUTO_FIELDS = /^(hoàn thành lúc|tình trạng hạn|hạn lúc giao|số lần mở lại|số lần dời hạn)$/i; // hệ thống tự điền theo thay đổi khác, hiện ra chỉ thêm nhiễu
let shownId = null; // task đang hiện trong khung: mở task mới thì cuộn xuống dòng mới nhất
const histList = v => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]);
function histText(h, v) {
  if (h.type.startsWith('period')) { // server có thể trả số phút hoặc chuỗi ISO "PT3H30M"
    if (typeof v === 'number') return fmtEst(v);
    const iso = typeof v === 'string' && /^PT(?:(\d+)H)?(?:(\d+)M)?$/.exec(v);
    if (iso) return fmtEst(Number(iso[1] || 0) * 60 + Number(iso[2] || 0));
  }
  return v?.idReadable || fieldText({ name: h.field, value: v, projectCustomField: { field: { fieldType: { id: h.type } } } }) || '?';
}
function historyRow(h) {
  const row = el('div', 'hs'), from = histList(h.removed), to = histList(h.added);
  const isState = /^state/.test(h.type) || /^(trạng thái|state)$/i.test(h.field);
  const val = v => { const s = el('span', 'hs-v', histText(h, v)); if (isState) s.dataset.tone = stateTone(v?.name); return s; };
  const vals = l => (l.length ? l.map(val) : [el('span', 'hs-v none', tr('detail.histEmpty'))]);
  row.append(el('b', '', h.author));
  if (h.kind === 'IssueCreated') row.append(tr('detail.histCreated'));
  else if (h.kind === 'Description') row.append(tr('detail.histDescription'));
  else if (h.kind === 'Attachments' || h.kind === 'Links') {
    const what = h.kind === 'Links' ? h.field : tr('detail.histFile');
    if (to.length) row.append(tr('detail.histAdded', what), ...to.map(val));
    if (from.length) row.append(tr('detail.histRemoved', what), ...from.map(val));
  } else {
    const what = h.kind === 'Summary' ? tr('create.title') : h.kind === 'Project' ? tr('create.project') : I18n.field(h.field);
    row.append(tr('detail.histChanged', what), ...vals(from), '→', ...vals(to));
  }
  const time = el('time', '', fmtDateTime(h.at));
  time.title = Ed.relTime(h.at);
  row.append(time);
  return row;
}
// Thay nội dung khung cuộn: mới nhất nằm dưới cùng; đang xem ở giữa thì giữ nguyên chỗ
const atEnd = new Map(); // khung -> đang ở cuối?
function fillFeed(box, rows, toEnd) {
  const top = box.scrollTop, end = toEnd || atEnd.get(box);
  box.replaceChildren(...rows);
  box.scrollTop = end ? box.scrollHeight : top;
  atEnd.set(box, end);
}
for (const box of [$('#d-comments'), $('#d-history')]) { // ô viết cao lên hoặc ảnh tải xong: vẫn giữ ở dòng cuối
  const stick = () => { if (atEnd.get(box)) box.scrollTop = box.scrollHeight; };
  atEnd.set(box, true);
  box.addEventListener('scroll', () => atEnd.set(box, box.scrollHeight - box.scrollTop - box.clientHeight < 20));
  box.addEventListener('load', stick, true);
  new ResizeObserver(stick).observe(box);
}
function renderComments(list, toEnd) {
  $('#d-cm-count').textContent = list.length;
  fillFeed($('#d-comments'), list.length ? conversation(list) : [el('div', 'cm-none', tr('detail.noComments'))], toEnd);
}
function renderHistory(list, error, toEnd) {
  $('#d-hs-count').textContent = list.length;
  fillFeed($('#d-history'), error ? [el('small', '', error)] : list.length ? list.map(historyRow) : [el('small', '', tr('detail.noHistory'))], toEnd);
}

async function loadDetail(toEnd = false) {
  const id = detailId;
  try {
    const hist = api.taskHistory(id).then(list => ({ list }), e => ({ list: [], error: tr('detail.histError', clean(e)) })); // lỗi lịch sử không được làm hỏng phần comment
    const d = await api.taskDetail(id);
    if (id !== detailId) return; // đã mở task khác
    renderMeta(d);
    setDSchedInfo(d);
    const lk = $('#d-links');
    lk.replaceChildren();
    for (const l of d.links || []) {
      if (!l.issues?.length) continue;
      const label = l.direction === 'OUTWARD' ? l.linkType.sourceToTarget : l.linkType.targetToSource;
      const p = el('div', 'lk', label + ' (' + tr('detail.linksClosed', l.issues.filter(i => i.resolved).length, l.issues.length) + '): ');
      l.issues.forEach((i, n) => {
        const a = el('a', 'ilink' + (i.resolved ? ' done' : ''), i.idReadable + ' — ' + i.summary);
        a.href = '#'; a.title = tr('detail.openLinked', i.idReadable);
        a.onclick = ev => { ev.preventDefault(); if (ev.ctrlKey) api.openUrl(webUrl(i.idReadable)); else openDetail({ id: i.id, key: i.idReadable, summary: i.summary }, { push: true }); };
        p.append(a);
        if (n < l.issues.length - 1) p.append(document.createElement('br'));
      });
      lk.append(p);
    }
    detailFiles = [...(d.attachments || []), ...(d.comments || []).flatMap(c => c.attachments || [])];
    if (d.description) Ed.renderInto($('#d-desc'), d.description); else $('#d-desc').innerHTML = '<p class="muted">' + tr('detail.noDescription') + '</p>';
    renderAttachments(d);
    const first = shownId !== id;
    shownId = id;
    renderComments((d.comments || []).filter(c => !c.deleted).sort((a, b) => a.created - b.created), first || toEnd);
    const h = await hist;
    if (id === detailId) renderHistory(h.list.filter(x => !AUTO_FIELDS.test(x.field)), h.error, first);
  } catch (e) { $('#d-meta').replaceChildren(el('small', '', tr('common.error', clean(e)))); }
}
// File đính kèm của task mà mô tả chưa chèn vào (vd. ảnh tải lên ở web): ảnh hiện hình nhỏ, bấm phóng to; file khác mở bằng trình duyệt
function renderAttachments(d) {
  const used = new Set([...(d.description || '').matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map(m => { try { return decodeURIComponent(m[1]); } catch { return m[1]; } }));
  const files = (d.attachments || []).filter(f => f.url && !used.has(f.name));
  $('#d-att').hidden = !files.length;
  $('#d-att-count').textContent = files.length || '';
  $('#d-files').replaceChildren(...files.map(f => {
    if (/^image\//.test(f.mimeType || '')) {
      const img = el('img', 'md-img');
      img.dataset.src = f.url; img.alt = f.name; img.title = f.name;
      return img;
    }
    const a = el('a', 'file-chip', '📎 ' + f.name);
    a.href = fileUrl(f);
    a.dataset.file = encodeURIComponent(f.name);
    a.title = tr('detail.openFile', f.name);
    return a;
  }));
  Ed.hydrate($('#d-files'));
}
$('#d-close').onclick = () => $('#detail').close();
$('#d-back').onclick = () => { const prev = detailStack.pop(); if (prev) openDetail(prev); };
// ---- File đính kèm trong ô comment: tải lên task trước, rồi chèn tên file vào comment ----
let commentFiles = [];
function renderCommentFiles() {
  $('#d-filelist').replaceChildren(...commentFiles.map((f, i) => {
    const li = el('li', '', '📎 ' + f.name + ' (' + fmtSize(f.size) + ')');
    const b = el('button', 'small', '✕');
    b.type = 'button';
    b.title = tr('create.removeFile');
    b.onclick = () => { if ($('#d-send').disabled) return; commentFiles.splice(i, 1); renderCommentFiles(); };
    li.append(b);
    return li;
  }));
}
// Tên file nằm trong Markdown nên bỏ dấu cách và ngoặc; trùng tên với file đã có thì thêm số, kẻo comment trỏ nhầm file cũ
function commentFileName(f) {
  const ext = (f.type || '').split('/')[1] || (f.type ? 'bin' : 'txt');
  let name = f.name && f.name !== 'image.png' ? f.name : 'anh-' + Date.now() + '.' + (f.name ? 'png' : ext);
  name = name.replace(/[\s()\[\]<>:\/\\#?%]+/g, '_');
  if (!/\.[A-Za-z0-9]{1,8}$/.test(name)) name += '.txt';
  const taken = new Set([...detailFiles, ...commentFiles].map(x => x.name));
  const dot = name.lastIndexOf('.');
  let out = name;
  for (let n = 2; taken.has(out); n++) out = name.slice(0, dot) + '-' + n + name.slice(dot);
  return out;
}
function addCommentFiles(list) {
  for (const f of list) {
    if (commentFiles.some(a => a.file.name === f.name && a.size === f.size && a.file.lastModified === f.lastModified)) continue;
    commentFiles.push({ name: commentFileName(f), type: f.type, size: f.size, file: f });
  }
  renderCommentFiles();
}
$('#d-attach').onclick = () => $('#d-file-input').click();
$('#d-file-input').onchange = e => { addCommentFiles([...e.target.files]); e.target.value = ''; };
$('#d-comment-form').onsubmit = async e => {
  e.preventDefault();
  if (!commentEd || (commentEd.isEmpty() && !commentFiles.length)) { $('#d-msg').textContent = tr('detail.commentRequired'); return; }
  const send = $('#d-send');
  if (send.disabled) return; // đang gửi: bấm liên tiếp không tạo comment trùng
  send.disabled = true;
  $('#d-msg').textContent = '';
  const id = detailId, files = commentFiles, text = commentEd.getMarkdown(); // đổi sang task khác giữa chừng vẫn gửi đúng task
  try {
    for (const f of files) {
      if (f.sent) continue; // lần gửi trước đã tải lên rồi: không tải lại
      $('#d-msg').textContent = tr('detail.uploading', f.name);
      try { f.sent = await api.attachFile(id, { name: f.name, type: f.type, data: await f.file.arrayBuffer() }) || f.name; }
      catch (err) { throw new Error(tr('error.upload', f.name, clean(err))); }
    }
    const refs = files.map(f => (/^image\//.test(f.type) ? '!' : '') + `[${f.sent}](${f.sent})`);
    await api.addComment(id, [text, refs.join('\n\n')].filter(Boolean).join('\n\n'));
    if (id !== detailId) return;
    $('#d-msg').textContent = '';
    commentEd.clear();
    commentFiles = [];
    renderCommentFiles();
    await loadDetail(true);
  }
  catch (err) { if (id === detailId) $('#d-msg').textContent = tr('common.error', clean(err)); }
  finally { send.disabled = false; }
};
// Link trong nội dung (mô tả/comment) mở bằng trình duyệt ngoài, không điều hướng cửa sổ app
document.addEventListener('click', e => {
  const a = e.target.closest?.('.md a[href], .ed-vis a[href]');
  if (!a) return;
  if (a.closest('.ed-vis') && !(e.ctrlKey || e.metaKey)) { if (a.dataset.file) e.preventDefault(); return; } // trong ô soạn thảo: giữ Ctrl để mở link
  e.preventDefault();
  if (!a.dataset.file) return api.openUrl(a.getAttribute('href'));
  let name = a.dataset.file;
  try { name = decodeURIComponent(name); } catch { /* giữ nguyên */ }
  const f = [...detailFiles].reverse().find(x => x.name === name);
  if (f?.url) openFile(f);
});
// ---------- Xem file văn bản / Markdown ngay trong app; loại khác mở bằng trình duyệt ----------
const TEXT_FILE = /\.(txt|md|markdown|log|json|csv|tsv|xml|ya?ml|ini|conf|properties|sql|sh|bat|ps1|js|ts|jsx|tsx|css|html?|py|java|kt|cs|cpp|c|h|go|rs|php|rb|swift|dart|diff|patch)$/i;
const fileUrl = f => new URL(f.url, (settings.baseUrl || '').replace(/\/*$/, '/')).href;
let viewing = null; // file đang xem: kết quả tải về trễ của file trước không được ghi đè
async function openFile(f) {
  if (!TEXT_FILE.test(f.name)) return api.openUrl(fileUrl(f));
  viewing = f;
  const body = $('#v-body');
  $('#v-title').textContent = f.name;
  body.className = '';
  body.textContent = tr('common.loading');
  if (!$('#viewer').open) $('#viewer').showModal();
  try {
    const text = await api.fetchText(f.url);
    if (viewing !== f) return;
    if (/\.(md|markdown)$/i.test(f.name)) { body.className = 'md'; Ed.renderInto(body, text, true); }
    else body.replaceChildren(el('pre', '', text));
    body.scrollTop = 0;
  } catch (e) { if (viewing === f) body.textContent = tr('viewer.error', clean(e)); }
}
$('#v-web').onclick = () => viewing && api.openUrl(fileUrl(viewing));
$('#v-close').onclick = () => $('#viewer').close();
// Thả file trượt ra ngoài ô nhận: không để cửa sổ app mở file đó thay cho giao diện
for (const ev of ['dragover', 'drop']) document.addEventListener(ev, e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
// ---------- Khoá màn dưới khi có hộp thoại ----------
// Dialog đã chặn bấm vào màn dưới nhưng trang vẫn cuộn được: khoá cuộn cho tới khi đóng hết hộp thoại.
{
  const root = document.documentElement;
  const lock = () => {
    const open = !!$('dialog[open]');
    if (open === (root.style.overflow === 'hidden')) return;
    root.style.scrollbarGutter = open && innerWidth > root.clientWidth ? 'stable' : ''; // giữ chỗ thanh cuộn để trang không giật ngang
    root.style.overflow = open ? 'hidden' : '';
  };
  const watch = new MutationObserver(lock);
  $$('dialog').forEach(d => watch.observe(d, { attributes: true, attributeFilter: ['open'] }));
}
// ---------- Tabs, bộ lọc, tìm kiếm ----------
$$('header nav button').forEach(b => b.onclick = () => {
  $$('header nav button').forEach(x => x.classList.toggle('active', x === b));
  for (const s of ['tasks', 'new', 'board', 'projects', 'notifs', 'settings']) $('#tab-' + s).hidden = s !== b.dataset.tab;
  if (b.dataset.tab === 'new') loadProjects();
  if (b.dataset.tab === 'projects') loadProjectsTab();
});
$$('#tab-tasks .filters button').forEach(b => b.onclick = () => {
  filter = b.dataset.f;
  $$('#tab-tasks .filters button').forEach(x => x.classList.toggle('active', x === b));
  render();
});
$('#search').oninput = render;
$('#projfilter').onchange = render;
$('#refresh').onclick = () => mutate(() => api.refresh());
$('#source').onchange = async e => { source = e.target.value; renderSources(); await loadView(); render(); };
$('#showdone').onchange = async () => { await loadView(); render(); };

// bộ lọc đã lưu
$('#q-add').onclick = () => { $('#q-name').value = ''; $('#q-query').value = ''; $('#qdlg').showModal(); };
$('#q-cancel').onclick = () => $('#qdlg').close();
$('#q-form').onsubmit = async e => {
  e.preventDefault();
  const list = [...(settings.savedQueries || []), { name: $('#q-name').value.trim(), query: $('#q-query').value.trim() }];
  settings = await api.saveSettings({ savedQueries: list });
  source = 'q' + (list.length - 1);
  $('#qdlg').close();
  renderSources();
  await loadView();
  render();
};
$('#q-del').onclick = async () => {
  const s = curSource();
  if (s.saved == null || !confirm(tr('filter.confirmDelete', s.name))) return;
  settings = await api.saveSettings({ savedQueries: settings.savedQueries.filter((_, i) => i !== s.saved) });
  source = 'mine';
  renderSources();
  render();
};

// ---------- Tạo task (form động theo custom field của dự án + kiểm tra theo quy định) ----------
let projFields = [], newMe = null;
const norm = n => String(n).toLowerCase();
const HELP = {
  'tình trạng hạn': tr('help.systemFilled'), 'hoàn thành lúc': tr('help.systemFilledOnClose'), 'số lần mở lại': tr('help.systemCalculated'),
  'hạn lúc giao': tr('help.systemFilled'), 'số lần dời hạn': tr('help.systemCalculated'),
  'estimation': tr('help.estimation'),
  'hạn': tr('help.due', WORK_HOURS_TEXT),
  'ngoài kế hoạch': tr('help.unplanned'),
  'trễ do khách quan': tr('help.justifiedDelay'),
  'người gây lỗi': tr('help.bugCausedBy'),
  'qa phụ trách': tr('help.qaBug'), 'mức độ lỗi': tr('help.qaBug'), 'môi trường lỗi': tr('help.bugEnv'),
};
let reqMap = null; // yêu cầu bắt buộc thật theo Loại việc, dò từ server (null = chưa có / không dò được → dùng quy tắc có sẵn)
let projTemplate = '', autoDesc = ''; // mô tả mẫu của dự án (lấy từ draft của YouTrack) và đoạn đang được app tự điền
const BUG_TEMPLATE = 'Các bước tái hiện:\n\n1. …\n2. …\n\nKết quả thực tế:\n\n…\n\nKết quả mong muốn:\n\n…\n\n(Kèm ảnh/video nếu có)';

async function loadProjects() {
  const sel = $('#n-project');
  if (sel.options.length) return;
  try {
    (await api.listProjects()).forEach(p => { const o = new Option(p.name + ' (' + p.shortName + ')', p.id); o.dataset.short = p.shortName; sel.add(o); });
    await loadFields();
  } catch (e) { $('#n-msg').textContent = tr('create.projectsError', clean(e)); }
}

const projShort = () => $('#n-project').selectedOptions[0]?.dataset.short || '';
const nextDefaultDue = () => {
  const now = Date.now();
  for (let i = 0; i < 8; i++) {
    const d = new Date(Rules.dayStart(now) + i * 864e5 + 3600e3 * 2); // +2h để tránh lệch DST
    if (Rules.isWorkDay(d) && (i > 0 || now < Rules.atTime(now, Rules.DEFAULT_DUE_TIME))) return Rules.ymd(d.getTime()) + 'T' + Rules.DEFAULT_DUE_TIME;
  }
  return '';
};

function ctl(name) { const i = projFields.findIndex(f => norm(f.name) === norm(name)); return i < 0 ? null : $('#n-fields [data-i="' + i + '"]'); }
const forced = f => ['loại việc', 'assignee', 'hạn', 'estimation'].includes(norm(f.name));

// Hạn tự tính = thời điểm đang tạo + Estimation (chỉ tính giờ làm việc). Người dùng đã sửa tay Hạn thì giữ nguyên; xóa trống Hạn thì tự tính lại.
let dueAuto = true;
function autoDue() {
  const est = ctl('Estimation'), due = ctl('Hạn');
  if (!dueAuto || !est || !due || due === document.activeElement) return;
  if (est.disabled || !est.value.trim()) { due.value = nextDefaultDue(); syncScTime(); return; }
  const m = Rules.parseEstimateMin(est.value);
  if (m > 0 && m <= Rules.MAX_ESTIMATE_MIN) due.value = dueInput(Rules.addWorkMinutes(Date.now(), m)); // đang gõ dở / sai định dạng thì để nguyên
  syncScTime();
}

// ---- Hẹn giờ đổi trạng thái ngay khi tạo task ----
// Giờ hẹn mặc định = 1 phút trước Hạn và chạy theo Hạn; người dùng đã sửa tay thì giữ nguyên, xóa trống thì tự tính lại.
let scAuto = true;
function syncScTime() {
  const due = ctl('Hạn')?.value;
  if (scAuto && $('#n-sc-time') !== document.activeElement) $('#n-sc-time').value = due ? toLocalInput(new Date(due).getTime() - 60e3) : '';
}
function fillScNew() {
  const f = projFields.find(x => /^state/.test(x.ft)), sel = $('#n-sc-state'), keep = sel.value;
  $('#n-sc-box').hidden = !f?.options.length;
  sel.replaceChildren(new Option(tr('create.choose'), ''), ...(f?.options || []).map(o => new Option(o.label, o.value)));
  if (f?.options.some(o => o.value === keep)) sel.value = keep;
  syncScTime();
}
function refreshScNew() {
  $('#n-sc-wrap').hidden = $('#n-sc-help').hidden = !$('#n-sc-on').checked;
  syncScTime();
}
$('#n-sc-on').onchange = refreshScNew;
$('#n-sc-time').oninput = () => { scAuto = !$('#n-sc-time').value; };
// null = không hẹn giờ
const readScNew = () => ($('#n-sc-on').checked && !$('#n-sc-box').hidden
  ? { state: $('#n-sc-state').value, at: new Date($('#n-sc-time').value).getTime(), project: projShort() } : null);
setInterval(() => ctl('Estimation')?.value.trim() && autoDue(), 15e3); // form mở lâu thì hạn vẫn tính theo thời điểm hiện tại

function fieldEl(f, i) {
  const label = el('label', '', I18n.field(f.name) + (f.required || forced(f) ? ' *' : ''));
  let c;
  if (f.kind === 'select' || f.kind === 'user') {
    c = el('select');
    if (f.multi) { c.multiple = true; c.size = 4; }
    else if (!f.required || !f.defaults.length) c.add(new Option(f.required ? tr('create.choose') : tr('create.none'), ''));
    let want = f.defaults;
    if (!want.length && norm(f.name) === 'assignee' && newMe && f.options.some(o => o.value === newMe.login)) want = [newMe.login]; // mặc định giao cho mình
    f.options.forEach(o => { const on = want.includes(o.value); c.add(new Option(o.label, o.value, on, on)); });
  } else if (f.kind === 'text') {
    c = el('textarea'); c.rows = 3;
  } else {
    c = el('input');
    c.type = { date: 'date', datetime: 'datetime-local', number: 'number' }[f.kind] || 'text';
    if (f.kind === 'number') c.step = 'any';
    if (f.kind === 'period') c.placeholder = tr('create.estimationExample');
    if (norm(f.name) === 'hạn') { c.value = nextDefaultDue(); dueAuto = true; c.oninput = () => { dueAuto = !c.value; syncScTime(); }; }
    if (norm(f.name) === 'estimation') c.oninput = autoDue;
  }
  c.dataset.i = i;
  if (f.required && norm(f.name) !== 'estimation') c.required = true; // Estimation: kiểm tra trong validateNew (Bug/việc cha không bắt buộc)
  label.append(c);
  if (HELP[norm(f.name)]) label.append(el('small', '', HELP[norm(f.name)]));
  return label;
}

// Gợi ý ở đầu form; lỗi (thiếu thông tin, lỗi khi tạo…) hiện ở cuối form, ngay trên nút "Tạo task"
function showHint(text) {
  const h = $('#n-hint');
  h.hidden = !text;
  h.textContent = text || '';
}
function showErrors(text) {
  const e = $('#n-errors');
  e.hidden = !text;
  e.textContent = text || '';
  if (text) e.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

// ---- Đính kèm file ----
let attachments = [];
const fmtSize = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
function renderFiles() {
  const ul = $('#n-filelist');
  ul.replaceChildren(...attachments.map((f, i) => {
    const li = el('li', '', '📎 ' + f.name + ' (' + fmtSize(f.size) + ')');
    const b = el('button', 'small', '✕');
    b.type = 'button';
    b.title = tr('create.removeFile');
    b.onclick = () => { attachments.splice(i, 1); renderFiles(); };
    li.append(b);
    return li;
  }));
}
function addFiles(list) {
  for (const f of list) {
    const name = f.name && f.name !== 'image.png' ? f.name : 'ảnh-' + Date.now() + '-' + attachments.length + '.' + ((f.type || 'image/png').split('/')[1] || 'png'); // ảnh dán từ clipboard
    if (attachments.some(a => a.name === name && a.size === f.size)) continue;
    attachments.push({ name, type: f.type, size: f.size, file: f });
  }
  renderFiles();
}
$('#n-attach').onclick = () => $('#n-files').click();
$('#n-files').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
const descEd = Ed.createEditor($('#n-desc-box'), { placeholder: tr('create.descPlaceholder'), onFiles: addFiles });

// Điền mô tả mẫu nếu ô mô tả đang trống hoặc vẫn là đoạn app điền trước đó (người dùng chưa sửa gì)
function setAutoDesc(text) {
  const cur = descEd.getMarkdown().trim();
  if (cur && cur !== autoDesc.trim()) return;
  descEd.setMarkdown(String(text || '').replace(/([^\n])\n(?=\*\*)/g, '$1\n\n')); // mỗi tiêu đề in đậm của mẫu thành một đoạn riêng, cách đều như trên web
  autoDesc = descEd.getMarkdown(); // dạng đã chuẩn hóa, để so sánh đúng với nội dung người dùng chưa sửa
}

// Yêu cầu bắt buộc của loại việc đang chọn theo server (nếu đã dò được)
const reqNow = () => { const t = ctl('Loại việc')?.value; return reqMap && reqMap[t] ? reqMap[t] : null; };
const noEst = type => ['Bug', 'Feature'].includes(type); // quy định: Estimation chỉ bắt buộc với Task, User Story
const isReq = f => { const r = reqNow(); return f.required || (r ? r.fields.some(n => norm(n) === norm(f.name)) : forced(f) && !(norm(f.name) === 'estimation' && noEst(ctl('Loại việc')?.value))); };

// Ghi chú bắt buộc do workflow của server trả về bằng tiếng Việt: dịch các câu đã biết, câu lạ thì giữ nguyên
function noteText(n) {
  const m = /^tiêu đề.*?(\d+)\s*ký tự/i.exec(n);
  if (I18n.lang() === 'vi') return n;
  return m ? tr('create.noteTitle', m[1]) : /^mô tả/i.test(n) ? tr('create.noteDescription') : n;
}

// Field chỉ hiện khi đúng điều kiện của dự án (theo Loại việc, Trạng thái…), như form trên web. Field đang ẩn thì không gửi đi.
function shown(f, depth = 0) {
  if (norm(f.name) === 'estimation' && ctl('Loại việc')?.value === 'Feature' && !isReq(f)) return false; // Feature chia thành task con, không cần ước lượng
  const w = f.when, p = w && projFields.find(x => norm(x.name) === norm(w.field));
  if (!w || !p || depth > 5) return true;
  if (!shown(p, depth + 1)) return false;
  const c = ctl(p.name), v = !c ? [] : p.multi ? [...c.selectedOptions].map(o => o.value) : [c.value].filter(Boolean);
  return v.length ? v.some(x => w.values.includes(x)) : w.orEmpty;
}
function refreshVisible() {
  projFields.forEach((f, i) => {
    const c = $('#n-fields [data-i="' + i + '"]'), on = shown(f);
    if (!c) return;
    c.closest('label').hidden = !on;
    c.disabled = !on; // đang ẩn thì trình duyệt không bắt buộc nhập
  });
  autoDue(); // Estimation vừa ẩn/hiện: Hạn tự tính theo đó
}

// Gợi ý theo Loại việc / dự án (Bug, GAME)
function refreshHint() {
  refreshVisible();
  const tp = ctl('Loại việc'), type = tp ? tp.value : '', lines = [];
  projFields.forEach((f, i) => { // dấu * theo yêu cầu thật của server
    const t = $('#n-fields [data-i="' + i + '"]')?.parentElement?.firstChild;
    if (t && t.nodeType === 3) t.nodeValue = I18n.field(f.name) + (isReq(f) ? ' *' : '');
  });
  const sv = reqNow();
  if (sv) lines.push(tr('create.required', type, [sv.fields.map(n => I18n.field(n)).join(', '), ...sv.notes.map(noteText)].join('; ')));
  if (type === 'Bug') {
    lines.push(tr('create.bugHint'));
    setAutoDesc(BUG_TEMPLATE);
  } else setAutoDesc(projTemplate);
  if (projShort() === 'GAME') lines.push(tr('create.gameHint'));
  showHint(lines.join('\n'));
}

async function loadFields() {
  const box = $('#n-fields');
  box.textContent = tr('create.fieldsLoading');
  projFields = [];
  try {
    const [fields, me] = await Promise.all([api.projectFields($('#n-project').value), api.getMe().catch(() => null)]);
    newMe = me;
    projFields = fields;
    projTemplate = ''; reqMap = null;
    const pid = $('#n-project').value;
    api.projectRequirements(pid).then(map => { if (pid === $('#n-project').value) { reqMap = map && Object.keys(map).length ? map : null; refreshHint(); } }).catch(() => {}); // dò field bắt buộc từ server, chạy nền
    api.projectTemplate($('#n-project').value).then(t => { projTemplate = t || ''; refreshHint(); }).catch(() => {}); // mô tả mẫu như web, tải song song
    const els = fields.map((f, i) => fieldEl(f, i)), isAuto = (_, i) => AUTO_FIELDS.test(fields[i].name);
    box.replaceChildren(...els.filter((e, i) => !isAuto(e, i)), ...els.filter(isAuto)); // field hệ thống tự điền xếp cuối
    for (const n of new Set(['Loại việc', ...fields.filter(f => f.when).map(f => f.when.field)])) { const c = ctl(n); if (c) c.onchange = refreshHint; }
    refreshHint();
    fillScNew();
    await loadParents();
  } catch (e) { box.textContent = tr('create.fieldsError', clean(e)); }
}
// Danh sách việc cha để chọn: các việc chưa đóng trong dự án đang chọn; Feature (loại việc cha theo quy định) xếp lên đầu
let pendingParent = null; // task cha chọn sẵn từ màn chi tiết
async function loadParents() {
  const sel = $('#n-parent'), keep = sel.value;
  sel.replaceChildren(new Option(tr('create.parentChoose'), ''));
  const short = projShort();
  if (!short) return;
  try {
    const list = (await api.queryTasks('project: {' + short + '} #Unresolved')).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
    const mk = t => { const o = new Option(t.key + ' — ' + t.summary + (t.due ? ' (' + tr('common.dueAt', new Date(t.due).toLocaleString(I18n.locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })) + ')' : ''), t.key); if (t.due) o.dataset.due = t.due; return o; };
    sel.append(...list.map(mk)); // task thuộc loại việc nào cũng làm cha được
    if (pendingParent && !list.some(t => t.key === pendingParent.key)) sel.append(mk(pendingParent));
    if (!list.length && !pendingParent) sel.options[0].text = tr('create.parentEmpty');
    if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
  } catch (e) { sel.options[0].text = tr('create.parentError'); }
}

// Từ màn chi tiết: mở form tạo task, chọn sẵn dự án + task cha, đánh dấu là task con
async function startChildTask(t) {
  const short = String(t.key).replace(/-\d+$/, '');
  $('#detail').close();
  $('header nav button[data-tab=new]').click();
  await loadProjects();
  const sel = $('#n-project'), o = [...sel.options].find(x => x.dataset.short === short);
  if (!o) { $('#n-msg').textContent = tr('create.parentProjectMissing', short); return; }
  pendingParent = { key: t.key, summary: t.summary, due: t.due };
  sel.value = o.value;
  $('#n-ischild').checked = true;
  refreshRelation();
  await loadFields();
  $('#n-parent').value = t.key;
  pendingParent = null;
}
$('#n-project').onchange = loadFields; // loadFields cũng nạp lại danh sách việc cha
// Mặc định là task cha; tick "Đánh dấu đây là task con" thì phải chọn task cha để gắn vào
function refreshRelation() {
  const child = $('#n-ischild').checked;
  $('#n-parent-wrap').hidden = !child;
  if (!child) $('#n-parent').value = '';
  $('#n-rel-help').textContent = child
    ? tr('create.childHelp')
    : tr('create.parentHelp');
}
$('#n-ischild').onchange = refreshRelation;
refreshRelation();

function readFields() {
  return projFields.map((f, i) => {
    const c = $('#n-fields [data-i="' + i + '"]');
    if (!c || !shown(f)) return { name: f.name, ft: f.ft, value: null };
    let value;
    if (f.multi) value = [...c.selectedOptions].map(o => o.value);
    else if (f.kind === 'date') value = c.value ? Date.parse(c.value + 'T00:00:00Z') : null;
    else if (f.kind === 'datetime') value = c.value ? new Date(c.value).getTime() : null;
    else if (f.kind === 'number') value = c.value === '' ? null : Number(c.value);
    else value = c.value.trim();
    return { name: f.name, ft: f.ft, value };
  });
}

// Kiểm tra theo quy định trước khi gửi; trả về danh sách lỗi
async function validateNew(fields) {
  const errs = [], val = n => fields.find(f => norm(f.name) === norm(n))?.value;
  const empty = v => v == null || v === '' || (Array.isArray(v) && !v.length);
  const isChild = $('#n-ischild').checked, type = val('Loại việc');
  const sv = reqMap && reqMap[type];
  let need;
  if (sv) need = sv.fields.filter(n => isChild || norm(n) !== 'estimation'); // đã đồng bộ từ server; task cha để trống Estimation thì hỏi lại khi gửi
  else {
    need = ['Loại việc', 'Assignee', 'Hạn', ...(isChild && !noEst(type) ? ['Estimation'] : [])];
    if (type === 'Bug') need.push('Mức độ lỗi', 'Môi trường lỗi', 'QA phụ trách');
  }
  for (const note of sv?.notes || []) { // yêu cầu dạng văn bản của workflow: tiêu đề tối thiểu N ký tự, mô tả không để trống
    const min = /tiêu đề.*?(\d+)\s*ký tự/i.exec(note);
    if (min && $('#n-summary').value.trim().length < Number(min[1])) errs.push(tr('create.errTitle', min[1]));
    if (/^mô tả/i.test(note) && descEd.isEmpty()) errs.push(tr('create.errDescription'));
  }
  for (const n of need) if (projFields.some(f => norm(f.name) === norm(n) && shown(f)) && empty(val(n))) errs.push(tr('create.errRequired', I18n.field(n)));
  const due = val('Hạn');
  if (!empty(due) && !Rules.inWorkTime(due)) errs.push(tr('create.errDueHours', WORK_HOURS_TEXT));
  const est = val('Estimation');
  if (!empty(est)) {
    const m = Rules.parseEstimateMin(est);
    if (Number.isNaN(m)) errs.push(tr('create.errEstFormat'));
    else if (m > Rules.MAX_ESTIMATE_MIN) errs.push(tr('create.errEstMax'));
    else if (m <= 0) errs.push(tr('create.errEstZero'));
  }
  if (projShort() === 'GAME') {
    for (const n of ['Game', 'Thị trường']) if (projFields.some(f => norm(f.name) === norm(n) && shown(f)) && [].concat(val(n) || []).filter(Boolean).length !== 1) errs.push(tr('create.errGameOne', I18n.field(n)));
  }
  const po = $('#n-parent').selectedOptions[0], pk = $('#n-parent').value;
  if (isChild && !pk) errs.push(tr('create.errNoParent'));
  if (pk && po?.dataset.due && !empty(due) && due > Number(po.dataset.due)) {
    errs.push(tr('create.errDueAfterParent', pk, new Date(Number(po.dataset.due)).toLocaleString(I18n.locale())));
  }
  const sc = readScNew();
  if (sc && !sc.state) errs.push(tr('create.errScState'));
  else if (sc && !(sc.at > Date.now())) errs.push(tr('sched.errPast'));
  return errs;
}

// Enter không được tạo task (dễ tạo nhầm khi đang nhập dở): chỉ tạo khi bấm nút "Tạo task". Ô mô tả vẫn xuống dòng bình thường.
$('#new-form').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing && e.target.matches('input, button:not([type=button])')) e.preventDefault();
});
$('#new-form').onsubmit = async e => {
  e.preventDefault();
  $('#n-msg').textContent = tr('common.checking');
  const fields = readFields();
  const errs = await validateNew(fields);
  if (errs.length) { showErrors(errs.join('\n')); $('#n-msg').textContent = ''; return; }
  showErrors('');
  // Task cha được để trống Estimation, nhưng nếu không chia task con thì sẽ thiếu thông tin KI nên hỏi lại
  const est = fields.find(f => norm(f.name) === 'estimation'), type = fields.find(f => norm(f.name) === 'loại việc')?.value, sv = reqMap && reqMap[type];
  const needEst = sv ? sv.fields.some(n => norm(n) === 'estimation') : !noEst(type);
  if (est && !est.value && needEst && !$('#n-ischild').checked && !confirm(tr('create.confirmNoEst'))) { $('#n-msg').textContent = ''; return; }
  const sc = readScNew();
  if (sc && isResolvedName(sc.state) && !confirm(tr('create.confirmScResolve', sc.state))) { $('#n-msg').textContent = ''; return; }
  $('#n-msg').textContent = tr('create.creating');
  try {
    const files = await Promise.all(attachments.map(async a => ({ name: a.name, type: a.type, data: await a.file.arrayBuffer() })));
    data = await api.createTask({
      projectId: $('#n-project').value, summary: $('#n-summary').value.trim(), description: descEd.getMarkdown(),
      fields, assignMe: !projFields.some(f => norm(f.name) === 'assignee'), parentKey: $('#n-parent').value, files, schedule: sc,
    });
    $('#n-summary').value = '';
    descEd.clear();
    $('#n-ischild').checked = false;
    refreshRelation();
    $('#n-sc-on').checked = false;
    scAuto = true;
    refreshScNew();
    attachments = [];
    renderFiles();
    await loadFields(); // đồng thời nạp lại danh sách việc cha (có thể vừa tạo việc cha mới)
    $('#n-msg').textContent = tr(sc ? 'create.createdSched' : 'create.created');
    render();
    document.dispatchEvent(new Event('task:created')); // tab Bảng đóng hộp tạo task và tải lại
  } catch (err) { $('#n-msg').textContent = ''; showErrors(tr('common.error', clean(err))); }
};

// ---------- Cài đặt ----------
const map = {
  baseUrl: '#s-url', dueField: '#s-due', stateField: '#s-statef', doneState: '#s-done',
  checkMinutes: '#s-check', cacheLimitMB: '#s-cachelimit', warnWorkHours: '#s-warnw', lastCallMinutes: '#s-lastmin', remindMinutes: '#s-remind', snoozeMinutes: '#s-snooze',
  summaryTime: '#s-sumt', staleDays: '#s-staled', inProgressStates: '#s-inprog',
  checkTimes: '#s-checkt', preCheckMinutes: '#s-pre', kiTypes: '#s-kitypes', holdStates: '#s-hold',
};
const checks = {
  notifyNoTask: '#s-nonotask', notifyDue: '#s-notifydue', notifyLastCall: '#s-lastcall', autoStart: '#s-auto', notifyEvents: '#s-events', notifyNewTask: '#s-newtask', notifyBug: '#s-bug', notifyReopen: '#s-reopen', notifyState: '#s-state', notifyStateMine: '#s-state-mine', notifyStateReporter: '#s-state-rep', notifyStateQA: '#s-state-qa', notifyTesting: '#s-testing',
  notifyDueChange: '#s-duechg', notifyComment: '#s-comment', notifyCommentReporter: '#s-comment-rep', notifyCommentQA: '#s-comment-qa', eventsOnlyWorkHours: '#s-evwh',
  notifyBriefing: '#s-brief', notifyStale: '#s-stale', debugLog: '#s-debuglog', autoCleanup: '#s-autoclean', autoUpdate: '#s-autoupdate',
};

function renderLeave() {
  const ul = $('#lv-list');
  ul.replaceChildren(...(settings.leave || []).map((r, i) => {
    const li = el('li', '', '🏖 ' + r.from + (r.to && r.to !== r.from ? ' → ' + r.to : ''));
    const b = el('button', '', tr('common.delete'));
    b.type = 'button';
    b.onclick = async () => { settings = await api.saveSettings({ leave: settings.leave.filter((_, k) => k !== i) }); renderLeave(); render(); };
    li.append(b);
    return li;
  }));
  if (!settings.leave?.length) ul.textContent = tr('settings.leaveEmpty');
}
$('#lv-add').onclick = async () => {
  const from = $('#lv-from').value, to = $('#lv-to').value || from;
  if (!from || to < from) { $('#s-msg').textContent = tr('settings.leaveInvalid'); return; }
  settings = await api.saveSettings({ leave: [...(settings.leave || []), { from, to }].sort((a, b) => a.from.localeCompare(b.from)) });
  $('#lv-from').value = $('#lv-to').value = '';
  renderLeave();
  render();
};

let savedForm = ''; // ảnh chụp form cài đặt lúc nạp, để biết có thay đổi chưa lưu không
// Danh sách trạng thái để chọn "chỉ báo khi chuyển sang…": gộp trạng thái các dự án đã nạp (hoặc danh sách chung), giữ cả mục đã chọn
function renderStateList() {
  const chosen = new Set(settings.notifyStateList || []);
  const all = [...new Set([...Object.values(projStates).flat(), ...(Object.keys(projStates).length ? [] : states), ...chosen])];
  const box = $('#s-statelist');
  box.replaceChildren(...all.map(s => {
    const l = el('label', 'row'), c = document.createElement('input');
    c.type = 'checkbox'; c.value = s; c.checked = chosen.has(s);
    l.append(c, document.createTextNode(' ' + s));
    return l;
  }));
}
function fillSettings() {
  renderLeave();
  renderStateList();
  for (const [k, s] of Object.entries(map)) $(s).value = settings[k] ?? '';
  for (const [k, s] of Object.entries(checks)) $(s).checked = !!settings[k];
  $('#s-token').placeholder = settings.hasToken ? tr('settings.tokenSaved') : tr('settings.tokenPaste');
  savedForm = JSON.stringify(readSettings());
}
function readSettings() {
  const o = { token: $('#s-token').value.trim() };
  for (const [k, s] of Object.entries(map)) o[k] = $(s).type === 'number' ? Number($(s).value) : $(s).value.trim();
  for (const [k, s] of Object.entries(checks)) o[k] = $(s).checked;
  o.notifyStateList = [...document.querySelectorAll('#s-statelist input:checked')].map(c => c.value);
  return o;
}
$('#set-form').onsubmit = async e => {
  e.preventDefault();
  try {
    settings = await api.saveSettings(readSettings());
    $('#s-token').value = '';
    fillSettings();
    renderSources();
    renderChip();
    $('#s-msg').textContent = tr('settings.saved');
    $('#n-project').replaceChildren();
    data = await api.getTasks();
    states = await api.listStates();
    render();
  } catch (err) { $('#s-msg').textContent = tr('common.error', clean(err)); }
};
$('#s-test').onclick = async () => {
  $('#s-msg').textContent = tr('common.checking');
  try { $('#s-msg').textContent = await api.testConnection(readSettings()); }
  catch (err) { $('#s-msg').textContent = tr('common.error', clean(err)); }
};

api.onTasks(async d => { data = d; await loadView(); render(); }); // loadView bỏ qua khi đang xem 'Task của tôi'; các nguồn khác (bộ lọc, quá hạn, cả task đã xong) cũng tự nạp lại
window.addEventListener('focus', () => api.refresh()); // mở lại cửa sổ từ khay/thông báo thì lấy dữ liệu mới ngay
setInterval(render, 60e3); // cập nhật nhãn quá hạn theo thời gian
(async () => {
  if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true })); // đợi board.js, notifs.js gắn xong sự kiện
  settings = await api.getSettings();
  Theme.apply(settings.ui);
  fillSettings();
  paintUi();
  renderSources();
  if (!settings.hasToken) $('header nav button[data-tab=settings]').click();
  else if (!$('#tab-board').hidden) $('header nav button[data-tab=board]').click(); // mở app vào Dashboard; đã sang tab khác (đổi ngôn ngữ, bấm thông báo) thì giữ nguyên
  data = await api.getTasks();
  render();
  if (settings.hasToken) api.listStates().then(s => { states = s; render(); });
})();

// ---------- Ảnh đại diện: chọn ảnh, nén dưới 50 KB, tải lên YouTrack ----------
let avPending = null; // ảnh đã nén, chờ bấm Lưu: { dataUri, bytes }
function fillAvatar(node, name, login) { node.textContent = initials(name); node.style.background = colorOf(login || name); node.style.backgroundImage = ''; }
async function refreshAvatar() {
  try {
    const m = await api.getMe();
    fillAvatar($('#av-now'), m.fullName || m.login, m.login);
    paintAvatar($('#av-now'), m.avatarUrl);
  } catch { /* chưa cấu hình */ }
}
const blobToDataUri = b => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsDataURL(b); });
async function compressAvatar(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const s = Math.min(bmp.width, bmp.height), sx = (bmp.width - s) / 2, sy = (bmp.height - s) / 2; // cắt vuông ở giữa
  const encode = async (size, quality) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); // JPEG không có nền trong suốt
    g.drawImage(bmp, sx, sy, s, s, 0, 0, size, size);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', quality));
    return { bytes: blob.size, dataUri: await blobToDataUri(blob) };
  };
  try { return await ImgFit.fit(encode); } finally { bmp.close(); }
}
const setAvPending = v => {
  avPending = v;
  $('#av-save').disabled = !v;
  $('#av-new-box').hidden = !v;
  if (v) { const n = $('#av-new'); n.textContent = ''; n.style.backgroundImage = 'url("' + v.dataUri + '")'; n.style.backgroundSize = 'cover'; n.style.backgroundPosition = 'center'; }
};
$('#av-pick').onclick = () => $('#av-file').click();
$('#av-file').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  setAvPending(null);
  $('#av-info').textContent = tr('avatar.compressing');
  try {
    const r = await compressAvatar(f);
    if (!r.ok) { $('#av-info').textContent = tr('avatar.err.tooBig'); return; }
    setAvPending(r);
    $('#av-info').textContent = tr('avatar.compressed', fmtBytes(f.size), fmtBytes(r.bytes), r.size + '×' + r.size);
  } catch (err) { $('#av-info').textContent = tr('avatar.err.read'); }
};
async function sendAvatar(opts, okMsg) {
  try {
    await api.setAvatar(opts);
    avatarCache.clear(); // ảnh cũ trong bộ nhớ không còn đúng
    setAvPending(null);
    $('#av-info').textContent = okMsg;
    await refreshAvatar();
    render();
  } catch (err) { $('#av-info').textContent = tr('common.error', clean(err)); }
}
$('#av-save').onclick = () => avPending && sendAvatar({ kind: 'upload', dataUri: avPending.dataUri }, tr('avatar.saved'));
$('#av-gravatar').onclick = () => sendAvatar({ kind: 'gravatar' }, tr('avatar.savedGravatar'));
$('#av-default').onclick = () => confirm(tr('avatar.confirmDefault')) && sendAvatar({ kind: 'default' }, tr('avatar.savedDefault'));

// ---------- Dữ liệu: dọn rác, chuyển thư mục ----------
const fmtBytes = n => (n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
async function refreshDataInfo() {
  try {
    const i = await api.dataInfo(), u = i.usage;
    $('#data-dir').textContent = i.dir;
    $('#data-usage').textContent = tr('data.usage', fmtBytes(u.total), fmtBytes(u.data), fmtBytes(u.logs), fmtBytes(u.cache));
    $('#data-reset').hidden = i.isDefault;
    const err = $('#data-error');
    err.hidden = !i.error;
    err.textContent = i.error ? tr('data.moveFailed', i.failedTarget, i.error) : '';
  } catch { /* chưa sẵn sàng */ }
}
$('#data-clean').onclick = async () => {
  try { const r = await api.dataClean(); $('#s-msg').textContent = tr('data.cleaned', fmtBytes(r.freed)); refreshDataInfo(); refreshLogInfo(); } catch (e) { $('#s-msg').textContent = tr('common.error', clean(e)); }
};
$('#data-open').onclick = () => api.dataOpen();
async function moveData(toDefault) {
  try {
    const r = await api.dataPick(toDefault);
    if (r.canceled) return;
    if (r.error) { $('#s-msg').textContent = ({ notAbsolute: tr('data.err.notAbsolute'), same: tr('data.err.same'), nested: tr('data.err.nested', r.target), notEmpty: tr('data.err.notEmpty', r.target), notWritable: tr('data.err.notWritable', r.target) })[r.error] || tr('common.error', r.error); return; }
    if (!confirm(tr('data.confirmMove', r.target))) return;
    await api.dataApply(r.target); // app khởi động lại, chép dữ liệu rồi mở lên ở chỗ mới
  } catch (e) { $('#s-msg').textContent = tr('common.error', clean(e)); }
}
$('#data-move').onclick = () => moveData(false);
$('#data-reset').onclick = () => moveData(true);

// ---------- Log ----------
async function refreshLogInfo() {
  try {
    const i = await api.logInfo();
    const size = i.bytes >= 1048576 ? (i.bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(i.bytes / 1024)) + ' KB';
    $('#log-info').textContent = tr(i.enabled ? 'log.infoDetail' : 'log.infoErrors', i.files, size);
  } catch { /* chưa sẵn sàng */ }
}
$('#log-export').onclick = async () => {
  try { const p = await api.logExport(); $('#s-msg').textContent = p ? tr('log.saved', p) : ''; } catch (e) { $('#s-msg').textContent = tr('common.error', clean(e)); }
};
$('#log-open').onclick = () => api.logOpen();
$('#log-clear').onclick = async () => { if (confirm(tr('log.confirmClear'))) { await api.logClear(); refreshLogInfo(); } };
$$('header nav button').forEach(b => b.addEventListener('click', () => b.dataset.tab === 'settings' && (refreshLogInfo(), refreshDataInfo(), refreshAvatar(), renderStateList())));
// lỗi JavaScript trong giao diện cũng ghi vào log
window.addEventListener('error', e => api.logClient('error', 'JS error: ' + e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
window.addEventListener('unhandledrejection', e => api.logClient('error', 'Promise lỗi: ' + (e.reason?.message || e.reason)));

// ---------- Cập nhật ----------
// "Có gì mới": vài bản gần nhất, bấm "Xem chi tiết" thì hiện hết
const NOTES_SHOWN = 5;
let notesFor = '', notesList = [], notesAll = false;
function renderNotes() {
  const list = notesAll ? notesList : notesList.slice(0, NOTES_SHOWN);
  $('#upd-notes div').replaceChildren(...list.map(n => {
    const box = el('section', 'upd-ver');
    box.append(el('b', '', n.version + (n.version === notesCurrent ? ' · ' + tr('update.notesCurrent') : '')), el('p', '', n.text)); // chữ thuần: nội dung lấy từ mạng, không chèn HTML
    return box;
  }));
  const more = $('#upd-more');
  more.hidden = notesList.length <= NOTES_SHOWN;
  more.textContent = notesAll ? tr('update.notesLess') : tr('update.notesMore', notesList.length);
  $('#upd-notes').hidden = !notesList.length;
}
let notesCurrent = '';
async function showNotes(version, current) {
  notesCurrent = current;
  if (!version || version === notesFor) return;
  notesFor = version;
  notesList = await api.updateHistory();
  if (!notesList.some(n => n.version === version)) notesFor = ''; // chưa có ghi chú của bản này: lần sau thử lại
  renderNotes();
}
$('#upd-more').onclick = () => { notesAll = !notesAll; renderNotes(); };
function showUpdate(s) {
  const bar = $('#update-bar'), btn = $('#update-btn'), txt = $('#update-text');
  const info = {
    idle: '', checking: tr('update.checking'), uptodate: tr('update.latest', s.current),
    available: tr('update.available', s.version, s.current), downloading: tr('update.downloading', s.version, s.percent || 0),
    ready: tr('update.ready', s.version), error: tr('update.error', s.error || ''),
  }[s.status] || '';
  $('#upd-info').textContent = info;
  showNotes(s.version || s.current, s.current);
  const show = ['available', 'downloading', 'ready'].includes(s.status) && $('#update-bar').dataset.hide !== s.version + s.status;
  bar.hidden = !show;
  btn.hidden = s.status === 'downloading';
  txt.textContent = info;
  if (s.status === 'ready') { btn.textContent = tr('update.restart'); btn.onclick = () => api.updateInstall(); }
  if (s.status === 'available') { btn.textContent = tr('update.download'); btn.onclick = () => api.updateDownload(); }
  $('#update-later').onclick = () => { bar.dataset.hide = s.version + s.status; bar.hidden = true; };
}
api.onUpdate(showUpdate);
// Mở từ popup thông báo: đóng các khung đang che phía trên rồi đưa tới đúng chỗ
const closeOverlays = () => ['#lightbox', '#viewer'].forEach(d => { if ($(d).open) $(d).close(); });
api.onOpenTask(async t => {
  closeOverlays();
  $('header nav button[data-tab=tasks]').click();
  await openDetail(t);
  if (t.comment && detailId === t.id) showNewComment();
});
api.onOpenNotifs(() => {
  closeOverlays();
  if ($('#detail').open) $('#detail').close();
  $('header nav button[data-tab=notifs]').click();
  scrollTo(0, 0);
});
// Cuộn tới comment mới nhất của người khác (ưu tiên comment nhắc tên mình) và làm nổi nó lên một lúc
function showNewComment() {
  const others = $$('#d-comments .cm:not(.mine)');
  const named = others.filter(c => [...c.querySelectorAll('.mention')].some(m => m.textContent === '@' + meLogin));
  const target = named.at(-1) || others.at(-1);
  if (!target) return;
  target.scrollIntoView({ block: 'center' });
  target.classList.add('flash');
  setTimeout(() => target.classList.remove('flash'), 2500);
}
api.updateState().then(s => {
  showUpdate(s);
  $('#upd-help').textContent = s.auto
    ? tr(s.needsPassword ? 'update.helpDeb' : 'update.helpAuto', s.current)
    : tr('update.helpManual', s.current);
});
$('#upd-check').onclick = () => api.updateCheck();

// Bấm vào ảnh để xem phóng to; ← → chuyển giữa các ảnh cùng màn chi tiết; sao chép / lưu bằng nút, phím tắt hoặc chuột phải
const shownImg = i => i && i.src && !i.classList.contains('broken');
let lbList = [], lbAt = 0;
document.addEventListener('click', e => { const i = e.target.closest?.('.md img.md-img'); if (shownImg(i)) openLightbox(i); });
function openLightbox(img) {
  // danh sách theo đúng thứ tự trên màn hình; cùng một ảnh chèn nhiều chỗ chỉ tính một lần
  const all = [...(img.closest('dialog') || document).querySelectorAll('.md img.md-img')].filter(shownImg);
  lbList = [...new Map(all.map(i => [i.src, { src: i.src, alt: i.alt }])).values()];
  showImage(lbList.findIndex(x => x.src === img.src));
  $('#lightbox').showModal();
}
function showImage(n) {
  lbAt = (n + lbList.length) % lbList.length;
  const img = $('#lb-img');
  img.src = lbList[lbAt].src; img.alt = lbList[lbAt].alt || '';
  img.classList.remove('actual');
  $('#lb-prev').hidden = $('#lb-next').hidden = lbList.length < 2;
  lbHint();
}
function lbHint(msg) {
  const zoom = $('#lb-img').classList.contains('actual') ? tr('image.actualHint') : tr('image.zoomHint');
  $('#lb-hint').textContent = msg || (lbList.length > 1 ? `${lbAt + 1}/${lbList.length} · ← → · ` : '') + zoom;
}
async function copyImage(src) { // clipboard chỉ nhận PNG/JPEG: vẽ lại thành PNG để GIF, WebP, SVG cũng chép được
  const i = new Image();
  i.src = src;
  await i.decode();
  const c = document.createElement('canvas');
  c.width = i.naturalWidth; c.height = i.naturalHeight;
  c.getContext('2d').drawImage(i, 0, 0);
  await api.copyImage(c.toDataURL('image/png'));
}
async function imageAction(action, { src, alt }) {
  const say = m => ($('#lightbox').open ? lbHint(m) : ($('#d-msg').textContent = m));
  try {
    if (action === 'copy') { await copyImage(src); say(tr('image.copied')); }
    else if (action === 'save') { const file = await api.saveImage(src, alt); if (file) say(tr('image.saved', file)); }
  } catch (e) { say(tr('common.error', clean(e))); }
}
document.addEventListener('contextmenu', async e => {
  const i = e.target.closest?.('.md img.md-img, #lb-img');
  if (!shownImg(i)) return;
  e.preventDefault();
  const pic = { src: i.src, alt: i.alt };
  const action = await api.imageMenu();
  if (action) imageAction(action, pic);
});
$('#lb-img').onclick = e => { e.stopPropagation(); $('#lb-img').classList.toggle('actual'); lbHint(); };
$('#lightbox').onclick = e => { if (e.target.id !== 'lb-img' && !e.target.closest('button')) $('#lightbox').close(); };
$('#lb-close').onclick = () => $('#lightbox').close();
$('#lb-prev').onclick = () => showImage(lbAt - 1);
$('#lb-next').onclick = () => showImage(lbAt + 1);
$('#lb-copy').onclick = () => imageAction('copy', lbList[lbAt]);
$('#lb-save').onclick = () => imageAction('save', lbList[lbAt]);
$('#lightbox').addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
  if (!mod && !e.altKey && (key === 'arrowleft' || key === 'arrowright')) showImage(lbAt + (key === 'arrowleft' ? -1 : 1));
  else if (mod && key === 'c') imageAction('copy', lbList[lbAt]);
  else if (mod && key === 's') imageAction('save', lbList[lbAt]);
  else return;
  e.preventDefault();
});

// ---------- Cài đặt: mục con ----------
function showSec(sec) {
  $$('.setnav button').forEach(b => b.classList.toggle('active', b.dataset.sec === sec));
  $$('.sset').forEach(s => { s.hidden = s.dataset.sec !== sec; });
  if (sec === 'log') refreshLogInfo();
  if (sec === 'schedule') openSchedule();
}
$$('.setnav button').forEach(b => b.onclick = () => showSec(b.dataset.sec));

// ---------- Giao diện ----------
const uiNow = () => ({ ...Theme.DEFAULTS, ...(settings.ui || {}) });
function paintUi() {
  const u = uiNow();
  $$('#ui-theme button').forEach(b => b.classList.toggle('on', b.dataset.v === u.theme));
  $$('#ui-accent button').forEach(b => b.classList.toggle('on', b.dataset.v === u.accent));
  $('#ui-font').value = u.font;
  $('#ui-fs').value = u.fontSize;
  $('#ui-fs-val').textContent = u.fontSize + ' px';
  $('#ui-compact').checked = !!u.compact;
}
// Đổi ngôn ngữ: lưu rồi nạp lại giao diện, quay về đúng mục này
const typingTask = () => $('#n-summary').value.trim() || attachments.length || (!descEd.isEmpty() && descEd.getMarkdown().trim() !== autoDesc.trim());
async function setLang(lang) {
  if (lang === I18n.lang()) return;
  if ((typingTask() || JSON.stringify(readSettings()) !== savedForm) && !confirm(tr('ui.confirmLang'))) return;
  try { await api.saveUi({ ...uiNow(), lang }); } catch (e) { $('#s-msg').textContent = tr('ui.saveError', clean(e)); return; }
  sessionStorage.setItem('openSec', 'ui');
  location.reload();
}
async function setUi(patch) {
  settings.ui = { ...uiNow(), ...patch };
  Theme.apply(settings.ui);
  paintUi();
  try { await api.saveUi(settings.ui); } catch (e) { $('#s-msg').textContent = tr('ui.saveError', clean(e)); }
}
for (const [k, c] of Object.entries(Theme.ACCENTS)) {
  const b = el('button'); b.type = 'button'; b.dataset.v = k; b.title = k; b.style.background = c;
  b.onclick = () => setUi({ accent: k });
  $('#ui-accent').append(b);
}
for (const [k, [name]] of Object.entries(Theme.FONTS)) $('#ui-font').add(new Option(tr(name), k));
$$('#ui-theme button').forEach(b => b.onclick = () => setUi({ theme: b.dataset.v }));
$('#ui-font').onchange = e => setUi({ font: e.target.value });
$('#ui-fs').oninput = e => { $('#ui-fs-val').textContent = e.target.value + ' px'; Theme.apply({ ...uiNow(), fontSize: Number(e.target.value) }); };
$('#ui-fs').onchange = e => setUi({ fontSize: Number(e.target.value) });
$('#ui-compact').onchange = e => setUi({ compact: e.target.checked });
$('#ui-reset').onclick = () => setUi({ ...Theme.DEFAULTS });
paintUi();
$$('#ui-lang button').forEach(b => { b.classList.toggle('on', b.dataset.v === I18n.lang()); b.onclick = () => setLang(b.dataset.v); });
if (sessionStorage.getItem('openSec')) { // vừa nạp lại do đổi ngôn ngữ
  $('header nav button[data-tab=settings]').click();
  showSec(sessionStorage.getItem('openSec'));
  sessionStorage.removeItem('openSec');
}


// ---------- Quản lý dự án ----------
// Tính năng hiển thị theo quyền thật của tài khoản trên từng dự án (đọc từ /permissions/cache)
let projInfo = null;
const hasPerm = (p, re) => p.perms.some(k => re.test(k));
const webBase = () => (settings.baseUrl || '').replace(/\/+$/, '');
const projInitials = u => (u.fullName || u.login || '?').split(/\s+/).map(w => w[0]).slice(-2).join('').toUpperCase();

async function loadProjectsTab() {
  const msg = $('#p-msg');
  msg.textContent = tr('proj.loading');
  try { projInfo = await api.projectsInfo(); msg.textContent = ''; } catch (e) { msg.textContent = tr('proj.error', clean(e)); return; }
  $('#p-new').hidden = !projInfo.canCreate;
  renderProjects();
}

function renderProjects() {
  const box = $('#p-list');
  box.replaceChildren();
  if (!projInfo) return;
  const q = $('#p-search').value.trim().toLowerCase(), showArch = $('#p-archived').checked;
  const list = projInfo.projects.filter(p => (showArch || !p.archived) && (!q || (p.name + ' ' + p.shortName + ' ' + p.description).toLowerCase().includes(q)));
  if (!list.length) box.append(el('p', 'empty', tr('proj.empty')));
  for (const p of list) box.append(projectRow(p));
}

function projectRow(p) {
  const row = el('div', 'prow'), head = el('div', 'phead');
  head.append(el('span', 'picon', p.shortName.slice(0, 3)));
  const info = el('div', 'pinfo');
  info.append(el('b', '', p.name + (p.archived ? ' · ' + tr('proj.archived') : '')), el('small', '', p.shortName + (p.description ? ' — ' + p.description : '')));
  const av = el('div', 'pavatars');
  for (const u of p.members.slice(0, 6)) { const s = el("span", "avatar", projInitials(u)); s.title = (u.fullName || u.login) + (p.leader?.login === u.login ? ' (' + tr('proj.leader') + ')' : ''); paintAvatar(s, u.avatarUrl); av.append(s); }
  if (p.members.length > 6) av.append(el('span', 'avatar more', '+' + (p.members.length - 6)));
  const stats = el('div', 'pstats');
  head.append(info, stats, av);
  const body = el('div', 'pbody'); body.hidden = true;
  head.onclick = () => { body.hidden = !body.hidden; if (!body.hidden) fillProject(p, body, stats); };
  row.append(head, body);
  return row;
}

function fillProject(p, body, stats) {
  if (body.dataset.done) return;
  body.dataset.done = '1';
  const web = path => api.openUrl(webBase() + path);
  const act = (label, fn, cls) => { const b = el('button', cls || '', label); b.onclick = ev => { ev.stopPropagation(); fn(); }; return b; };
  const canCreate = hasPerm(p, /CREATE_ISSUE$/), canKb = hasPerm(p, /READ_ARTICLE$/);
  const bar = el('div', 'pactions');
  bar.append(
    act(tr('proj.viewTasks'), () => { projView = p; source = 'proj'; $('header nav button[data-tab=tasks]').click(); renderSources(); loadView().then(render); }, 'primary'),
    ...(canCreate ? [act(tr('proj.createTask'), async () => { $('header nav button[data-tab=new]').click(); await loadProjects(); const sel = $('#n-project'), o = [...sel.options].find(x => x.dataset.short === p.shortName); if (o) { sel.value = o.value; sel.dispatchEvent(new Event('change')); } })] : []),
    act(tr('proj.overview'), () => web('/projects/' + p.shortName)),
    act(tr('proj.issuesWeb'), () => web('/issues?q=' + encodeURIComponent('project: {' + p.shortName + '}'))),
    ...(canKb ? [act(tr('proj.kb'), () => web('/articles/' + p.shortName))] : []),
  );
  const canAdmin = hasPerm(p, /project-(update|admin)|PROJECT_ADMIN/i);
  if (canAdmin) bar.append(act(tr('proj.edit'), () => openProjectEdit(p)), act(tr('proj.addMember'), () => addMemberUi(p, body)));
  body.append(bar);
  const rows = el('div', 'pgrid');
  const cell = (k, v) => { const c = el('div', 'cell'); c.append(el('small', '', k), el('div', '', v)); return c; };
  rows.append(cell(tr('proj.leader'), p.leader ? (p.leader.fullName || p.leader.login) : '—'));
  { const c = el('div', 'cell'); c.append(el('small', '', tr('proj.members', p.members.length)));
    const wrap = el('div', 'chips');
    for (const u of p.members) {
      const chip = el('span', 'chip', u.fullName || u.login);
      if (canAdmin && u.id && u.own !== false) { const x = el('button', 'x', '✕'); x.title = tr('proj.removeMember'); x.onclick = ev => { ev.stopPropagation(); removeMemberUi(p, u); }; chip.append(x); }
      wrap.append(chip);
    }
    if (!p.members.length) wrap.textContent = '—';
    c.append(wrap); rows.append(c); }
  if (p.boards.length) { const c = el('div', 'cell'); c.append(el('small', '', tr('proj.boards'))); for (const b of p.boards) { const a = el('a', '', b.name); a.href = '#'; a.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); web('/agiles/' + b.id); }; c.append(a, document.createTextNode(' ')); } rows.append(c); }
  const caps = [[/CREATE_ISSUE$/, () => tr('proj.capCreate')], [/UPDATE_ISSUE$/, () => tr('proj.capUpdate')], [/DELETE_ISSUE$/, () => tr('proj.capDelete')], [/CREATE_COMMENT$/, () => tr('proj.capComment')], [/CREATE_ARTICLE$/, () => tr('proj.capKb')], [/project-(update|admin)/i, () => tr('proj.capAdmin')]];
  const c = el('div', 'cell'); c.append(el('small', '', tr('proj.myRights')));
  const ul = el('div', 'caps');
  for (const [re, k] of caps) ul.append(el('span', 'badge ' + (hasPerm(p, re) ? 'ok' : 'off'), (hasPerm(p, re) ? '✓ ' : '✗ ') + k()));
  c.append(ul); rows.append(c);
  body.append(rows);
  loadProjectStats(p, stats);
}

async function projAction(fn, okMsg) {
  const msg = $('#p-msg');
  try { await fn(); await loadProjectsTab(); $('#p-msg').textContent = okMsg; } catch (e) { msg.textContent = tr('proj.actionError', clean(e)); }
}
function removeMemberUi(p, u) {
  if (!confirm(tr('proj.confirmRemove', u.fullName || u.login, p.name))) return;
  projAction(() => api.removeProjectMember(p.id, u.id), tr('proj.removed', u.fullName || u.login));
}
async function addMemberUi(p, body) {
  let box = body.querySelector('.addmember');
  if (box) { box.remove(); return; }
  box = el('div', 'addmember');
  const sel = el('select'), ok = el('button', 'primary', tr('proj.addMember'));
  sel.append(new Option(tr('proj.loading'), ''));
  box.append(sel, ok); body.append(box);
  try {
    const have = new Set(p.members.map(m => m.id));
    const users = (await api.listUsers()).filter(u => !u.banned && !have.has(u.id));
    sel.replaceChildren(new Option(tr('proj.pickUser'), ''), ...users.map(u => new Option((u.fullName || u.login) + ' (' + u.login + ')', u.id)));
  } catch (e) { sel.replaceChildren(new Option(tr('proj.actionError', clean(e)), '')); }
  ok.onclick = ev => { ev.stopPropagation(); if (sel.value) projAction(() => api.addProjectMember(p.id, sel.value), tr('proj.added')); };
}
let editing = null;
function openProjectEdit(p) {
  editing = p;
  $('#pe-name').value = p.name; $('#pe-short').value = p.shortName; $('#pe-desc').value = p.description; $('#pe-arch').checked = p.archived;
  $('#pe-msg').textContent = ''; $('#pedlg').showModal();
}
$('#pe-cancel').onclick = () => $('#pedlg').close();
$('#pe-form').onsubmit = async e => {
  e.preventDefault();
  const p = editing, data = { name: $('#pe-name').value.trim(), shortName: $('#pe-short').value.trim().toUpperCase(), description: $('#pe-desc').value.trim(), archived: $('#pe-arch').checked };
  if (data.shortName !== p.shortName && !confirm(tr('proj.confirmShort', p.shortName, data.shortName))) return;
  try { await api.updateProject(p.id, data); $('#pedlg').close(); await loadProjectsTab(); $('#p-msg').textContent = tr('proj.saved', data.name); } catch (err) { $('#pe-msg').textContent = clean(err); }
};

async function loadProjectStats(p, stats) {
  stats.textContent = '…';
  try {
    const c = await api.projectCount(p.shortName);
    stats.replaceChildren(el('span', 'badge', tr('proj.statOpen', c.open ?? '?')), el('span', 'badge' + (c.over ? ' over' : ''), tr('proj.statOver', c.over ?? '?')), el('span', 'badge', tr('proj.statMine', c.mine ?? '?')));
  } catch { stats.textContent = ''; }
}

$('#p-search').oninput = renderProjects;
$('#p-archived').onchange = renderProjects;
let templates = null;
async function loadTemplates() {
  const sel = $('#pn-template');
  if (!templates) {
    try { templates = await api.projectTemplates(); } catch { templates = []; }
  }
  sel.replaceChildren(new Option(tr('proj.tplBasic'), ''), ...templates.map(t => { const o = new Option(t.name, t.id); o.title = t.description || ''; o.dataset.desc = t.description || ''; return o; }));
  sel.onchange = () => { $('#pn-tpl-desc').textContent = sel.selectedOptions[0]?.dataset.desc || ''; };
  sel.onchange();
}
$('#p-new').onclick = () => { $('#p-form').reset(); $('#pn-msg').textContent = ''; $('#pdlg').showModal(); loadTemplates(); };
$('#pn-cancel').onclick = () => $('#pdlg').close();
$('#p-form').onsubmit = async e => {
  e.preventDefault();
  const name = $('#pn-name').value.trim(), shortName = $('#pn-short').value.trim().toUpperCase();
  if (!confirm(tr('proj.confirmCreate', name, shortName))) return;
  try { await api.createProject({ name, shortName, description: $('#pn-desc').value.trim(), template: $('#pn-template').value }); $('#pdlg').close(); await loadProjectsTab(); $('#p-msg').textContent = tr('proj.created', shortName); } catch (err) { $('#pn-msg').textContent = clean(err); }
};

// ---------- Hẹn giờ đổi trạng thái ----------
let schedules = [];
const pad2 = n => String(n).padStart(2, '0');
const toLocalInput = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
let scEditing = null; // mục đang sửa (bản chụp lúc bấm Sửa)
// task của mục đang sửa có thể không còn trong danh sách (đã đóng, không còn được giao): dùng thông tin đã lưu trong mục
const scTask = () => {
  const id = $('#sc-task').value;
  return data.tasks.find(t => t.id === id) || (scEditing?.taskId === id ? { id, key: scEditing.key, summary: scEditing.summary, project: scEditing.project } : undefined);
};

async function loadScStates() {
  const t = scTask(), sel = $('#sc-state');
  sel.replaceChildren();
  if (!t) return;
  try {
    const list = await api.taskStates(t.id, t.project);
    const keep = scEditing?.taskId === t.id ? scEditing.state : ''; // đang sửa: giữ trạng thái đã hẹn
    sel.replaceChildren(...list.filter(s => s !== t.state || s === keep).map(s => new Option(s, s)));
    if (list.includes(keep)) sel.value = keep;
  } catch (e) { $('#sc-msg').textContent = tr('common.error', clean(e)); }
}
function fillScTasks(value) {
  const sel = $('#sc-task'), keep = sel.value;
  const open = data.tasks.filter(t => !t.resolved);
  sel.replaceChildren(...open.map(t => new Option(t.key + ' — ' + t.summary + ' [' + t.state + ']', t.id)));
  if (scEditing && !open.some(t => t.id === scEditing.taskId)) sel.add(new Option(scEditing.key + ' — ' + scEditing.summary, scEditing.taskId));
  if ([...sel.options].some(o => o.value === value)) sel.value = value;
}
function setScEditing(s) {
  scEditing = s ? { ...s } : null;
  $('#sc-add').textContent = tr(s ? 'sched.save' : 'sched.add');
  $('#sc-cancel-edit').hidden = !s;
  fillScTasks(s ? s.taskId : $('#sc-task').value);
  $('#sc-time').value = toLocalInput(s ? s.at : Math.ceil((Date.now() + 36e5) / 36e5) * 36e5);
  $('#sc-msg').textContent = '';
  loadScStates();
  renderSchedules();
}
function openSchedule() {
  if (scEditing) setScEditing(null);
  fillScTasks($('#sc-task').value);
  if (!$('#sc-time').value) $('#sc-time').value = toLocalInput(Math.ceil((Date.now() + 36e5) / 36e5) * 36e5);
  $('#sc-msg').textContent = '';
  loadScStates();
  api.schedList().then(l => { schedules = l; renderSchedules(); renderDSched(); });
}
function renderSchedules() {
  const ul = $('#sc-list');
  const when = ms => new Date(ms).toLocaleString(I18n.locale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  ul.replaceChildren(...schedules.map(s => {
    const li = el('li', 'sc ' + s.status + (s.id === scEditing?.id ? ' editing' : ''));
    const info = el('div', 'sc-info');
    info.append(el('b', '', s.key), el('span', '', ' ' + s.summary), el('small', '', tr('sched.line', s.state, when(s.at))));
    if (s.status === 'pending') info.append(countdown(s.at, '', true));
    const st = el('span', 'badge ' + (s.status === 'done' ? 'ok' : s.status === 'failed' || s.status === 'missed' ? 'over' : ''), ({ pending: tr('sched.st.pending'), running: tr('sched.st.running'), done: tr('sched.st.done'), failed: tr('sched.st.failed'), missed: tr('sched.st.missed') })[s.status]);
    if (s.status === 'failed' && s.error) st.title = s.error;
    li.append(info, st);
    if (s.status === 'done' && s.note) li.append(el('small', '', s.note));
    if (s.status === 'failed') li.append(el('small', 'err', s.error || ''));
    if (s.status !== 'done' && s.status !== 'running') {
      const b = el('button', '', tr('sched.edit'));
      b.type = 'button';
      b.onclick = () => { setScEditing(s); $('#sc-task').scrollIntoView({ block: 'center' }); };
      li.append(b);
    }
    if (s.status === 'pending') {
      const b = el('button', '', tr('common.cancel'));
      b.type = 'button';
      b.onclick = () => api.schedRemove(s.id);
      li.append(b);
    }
    return li;
  }));
  if (!schedules.length) ul.textContent = tr('sched.empty');
  $('#sc-clear').disabled = !schedules.some(s => s.status !== 'pending' && s.status !== 'running');
}
$('#sc-task').onchange = loadScStates;
$('#sc-add').onclick = async () => {
  const t = scTask(), state = $('#sc-state').value, at = new Date($('#sc-time').value).getTime(), msg = $('#sc-msg');
  if (!t || !state) { msg.textContent = tr('sched.errPick'); return; }
  if (!(at > Date.now())) { msg.textContent = tr('sched.errPast'); return; }
  if (isResolvedName(state) && !confirm(tr('sched.confirmResolve', t.key, state))) return;
  try {
    const d = { taskId: t.id, key: t.key, summary: t.summary, project: t.project, state, at };
    const edited = scEditing;
    if (edited) { await api.schedEdit(edited.id, d); setScEditing(null); }
    else await api.schedAdd(d);
    msg.textContent = tr(edited ? 'sched.saved' : 'sched.added', t.key, state, new Date(at).toLocaleString(I18n.locale()));
  } catch (e) { msg.textContent = /duplicate/.test(e.message) ? tr('sched.errDup') : tr('common.error', clean(e)); }
};
$('#sc-cancel-edit').onclick = () => setScEditing(null);
$('#sc-clear').onclick = () => api.schedClearDone();
api.onSched(l => {
  schedules = l;
  // mục đang sửa bị huỷ hoặc đã đến giờ chạy thì thoát chế độ sửa
  const cur = scEditing && l.find(s => s.id === scEditing.id);
  if (scEditing && (!cur || cur.status === 'done' || cur.status === 'running')) setScEditing(null);
  else renderSchedules();
  renderDSched();
});

// ---- Hẹn giờ ngay trong chi tiết task: xem, đặt, sửa, xóa ----
let dsTask = null, dsDue = null, dsEditing = null; // dsEditing: id mục đang sửa
function openDSched(t) {
  dsTask = { id: t.id, key: t.key, summary: t.summary, project: t.project || String(t.key).replace(/-\d+$/, ''), state: t.state };
  dsDue = t.due ?? null;
  closeDSchedForm();
  renderDSched();
  api.schedList().then(l => { schedules = l || []; renderDSched(); });
}
// trạng thái và Hạn mới nhất lấy từ chi tiết task (mở qua link thì chưa có sẵn)
function setDSchedInfo(d) {
  for (const f of d.customFields || []) {
    if (/^(trạng thái|state)$/i.test(f.name)) dsTask.state = f.value?.name ?? dsTask.state;
    else if (/^hạn$|due/i.test(f.name) && typeof f.value === 'number') dsDue = f.value;
  }
}
function closeDSchedForm() {
  dsEditing = null;
  $('#d-sc-form').hidden = true;
  $('#d-sc-new').hidden = false;
  $('#d-sc-msg').textContent = '';
}
async function openDSchedForm(s) {
  const t = dsTask, sel = $('#d-sc-state');
  closeDSchedForm();
  dsEditing = s?.id || null;
  $('#d-sc-new').hidden = true;
  $('#d-sc-form').hidden = false;
  $('#d-sc-save').textContent = tr(s ? 'sched.save' : 'sched.add');
  // mặc định 1 phút trước Hạn; không có Hạn hoặc đã qua thì lấy đầu giờ kế tiếp
  const before = dsDue ? dsDue - 60e3 : 0;
  $('#d-sc-time').value = toLocalInput(s ? s.at : before > Date.now() ? before : Math.ceil((Date.now() + 36e5) / 36e5) * 36e5);
  sel.replaceChildren(new Option(tr('create.choose'), ''));
  renderDSched();
  try {
    const list = await api.taskStates(t.id, t.project);
    if (t !== dsTask || dsEditing !== (s?.id || null)) return; // đã đổi task hoặc đổi mục đang sửa
    sel.append(...list.filter(x => x !== t.state || x === s?.state).map(x => new Option(x, x)));
    if (s) sel.value = s.state;
  } catch (e) { $('#d-sc-msg').textContent = tr('common.error', clean(e)); }
}
function renderDSched() {
  if (!dsTask) return;
  const mine = schedules.filter(s => s.taskId === dsTask.id);
  const on = mine.some(s => s.status === 'pending' || s.status === 'running');
  const status = $('#d-sc-status');
  status.textContent = tr(on ? 'sched.on' : 'sched.off');
  status.className = 'badge' + (on ? ' soon' : '');
  const when = ms => new Date(ms).toLocaleString(I18n.locale(), { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  $('#d-sc-list').replaceChildren(...mine.map(s => {
    const li = el('li', 'sc ' + s.status + (s.id === dsEditing ? ' editing' : ''));
    const info = el('div', 'sc-info');
    info.append(el('span', '', tr('sched.line', s.state, when(s.at))), el('small', s.status === 'failed' ? 'err' : '', ({ pending: tr('sched.st.pending'), running: tr('sched.st.running'), done: tr('sched.st.done'), failed: tr('sched.st.failed'), missed: tr('sched.st.missed') })[s.status] + (s.error ? ': ' + s.error : '')));
    if (s.status === 'pending') info.append(countdown(s.at, '', true));
    li.append(info);
    const btn = (text, fn) => { const b = el('button', '', text); b.type = 'button'; b.onclick = fn; li.append(b); };
    if (s.status !== 'done' && s.status !== 'running') btn(tr('sched.edit'), () => openDSchedForm(s));
    if (s.status !== 'running') btn(tr('sched.delete'), () => {
      if (s.status === 'pending' && !confirm(tr('sched.confirmDelete', dsTask.key, s.state))) return;
      if (s.id === dsEditing) closeDSchedForm();
      api.schedRemove(s.id);
    });
    return li;
  }));
}
$('#d-sc-new').onclick = () => openDSchedForm();
$('#d-sc-cancel').onclick = () => { closeDSchedForm(); renderDSched(); };
$('#d-sc-save').onclick = async () => {
  const t = dsTask, state = $('#d-sc-state').value, at = new Date($('#d-sc-time').value).getTime(), msg = $('#d-sc-msg');
  if (!state) { msg.textContent = tr('create.errScState'); return; }
  if (!(at > Date.now())) { msg.textContent = tr('sched.errPast'); return; }
  if (isResolvedName(state) && !confirm(tr('sched.confirmResolve', t.key, state))) return;
  const d = { taskId: t.id, key: t.key, summary: t.summary, project: t.project, state, at };
  try {
    if (dsEditing) await api.schedEdit(dsEditing, d); else await api.schedAdd(d);
    schedules = (await api.schedList()) || schedules;
    if (t !== dsTask) return;
    closeDSchedForm();
    renderDSched();
  } catch (e) { msg.textContent = /duplicate/.test(e.message) ? tr('sched.errDup') : tr('common.error', clean(e)); }
};
