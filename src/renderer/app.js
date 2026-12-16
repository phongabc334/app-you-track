const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let data = { tasks: [], error: null }, settings = {};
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
const fmtEst = m => (m == null ? '' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : ''));
const dueInput = ms => { if (dateOnly(ms)) return new Date(ms).toISOString().slice(0, 10) + 'T' + Rules.DEFAULT_DUE_TIME; const d = new Date(ms); return dueStr(ms) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };
const WORK_HOURS_TEXT = 'T2–T6, 8h15–12h00 và 13h15–17h30';
const isResolvedName = n => /^(closed|cancelled|done|fixed)$/i.test(n || '');
const isLastWork = t => Rules.countsAsWork(t, settings) && data.tasks.filter(x => Rules.countsAsWork(x, settings)).length === 1;
const lastWorkWarn = t => (isLastWork(t) ? '\n\n⚠ Đây là việc cuối cùng của bạn. Đóng xong bạn sẽ không còn việc nào — hãy nhận việc tiếp theo trong sprint hoặc báo Trưởng nhóm trước, nếu không sẽ bị ghi nhận "Không có việc".' : '');

// ---------- Nguồn dữ liệu (task của tôi / task tôi báo cáo / bộ lọc đã lưu) ----------
const sources = () => [
  { id: 'mine', name: 'Task của tôi (đang mở)' },
  { id: 'reported', name: 'Task tôi báo cáo', q: 'reporter: me' },
  { id: 'sysover', name: 'Việc của tôi đang quá hạn (theo hệ thống)', q: 'for: me {Tình trạng hạn}: {Quá hạn}' },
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
  $('#status').textContent = data.at ? 'Cập nhật ' + new Date(data.at).toLocaleTimeString('vi-VN') : '';

  renderChip();
  const tasks = currentTasks();
  // bộ lọc dự án
  const pf = $('#projfilter'), prev = pf.value;
  const projects = [...new Map(tasks.map(t => [t.project, t.projectName || t.project])).entries()];
  pf.replaceChildren(new Option('Tất cả dự án', ''), ...projects.map(([k, n]) => new Option(`${n} (${k})`, k)));
  pf.value = projects.some(([k]) => k === prev) ? prev : '';

  const all = tasks.filter(t => !pf.value || t.project === pf.value).map(t => ({ t, k: kind(t) }));
  const count = f => all.filter(x => f === 'all' || x.k === f).length;
  for (const f of ['all', 'over', 'soon', 'nodue']) $('#c-' + f).textContent = count(f);

  const q = $('#search').value.trim().toLowerCase();
  const rows = all
    .filter(x => (filter === 'all' || x.k === filter) && (!q || (x.t.key + ' ' + x.t.summary).toLowerCase().includes(q)))
    .sort((a, b) => (a.t.due ?? Infinity) - (b.t.due ?? Infinity));

  $('#empty').hidden = rows.length > 0;
  $('#list').replaceChildren(...rows.map(({ t, k }) => rowEl(t, k)));
}

function renderChip() {
  const chip = $('#kichip');
  chip.hidden = !settings.hasToken;
  if (Rules.onLeave(settings)) { chip.className = 'leave'; chip.textContent = '🏖 Đang nghỉ phép — không bị kiểm tra "Không có việc"'; return; }
  const n = data.tasks.filter(t => Rules.countsAsWork(t, settings)).length, nc = Rules.nextCheck(settings);
  const when = nc ? new Date(nc).toLocaleString('vi-VN', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  chip.className = n ? '' : 'warn';
  chip.textContent = n ? '✅ ' + n + ' việc hợp lệ · hệ thống kiểm tra tiếp: ' + when : '⚠ CHƯA CÓ VIỆC · hệ thống kiểm tra tiếp: ' + when;
  chip.title = 'Hệ thống kiểm tra lúc ' + settings.checkTimes + ' mỗi ngày làm việc. Không có việc nào chưa đóng (Task, Feature, User Story, Bug; không tính On Hold) sẽ bị ghi nhận "Không có việc".';
}

function rowEl(t, k) {
  const li = el('li', 'task ' + (t.resolved ? 'resolved' : k));
  const key = el('span', 'key', t.key);
  key.onclick = () => api.openUrl(t.url);
  const sum = el('div', 'sum');
  const meta = el('div', 'meta', [t.projectName, t.type, t.estMin != null ? 'Est ' + fmtEst(t.estMin) : '', t.priority].filter(Boolean).join(' · '));
  const miss = Rules.missingKI(t);
  if (miss.length) meta.append(el('span', 'miss', '  ⚠ Thiếu ' + miss.join(', ') + ' → không được tính KI'));
  sum.append(el('div', '', t.summary), meta);
  sum.title = 'Xem chi tiết';
  sum.onclick = () => openDetail(t);

  const sel = el('select');
  const opts = [...new Set([t.state, ...states].filter(Boolean))];
  sel.replaceChildren(...opts.map(s => new Option(s, s)));
  sel.value = t.state;
  sel.title = 'Đổi trạng thái';
  sel.onchange = () => {
    if (isResolvedName(sel.value) && !confirm('Đổi ' + t.key + ' sang ' + sel.value + '?' + lastWorkWarn(t))) { sel.value = t.state; return; }
    mutate(() => api.setState(t.id, sel.value));
  };

  const badge = el('span', 'badge ' + k, k === 'over' ? 'Quá hạn' : k === 'soon' ? 'Sắp đến hạn' : k === 'nodue' ? 'Chưa có hạn' : '');
  const date = Object.assign(document.createElement('input'), { type: 'datetime-local', value: t.due ? dueInput(t.due) : '', title: 'Đổi hạn (phải trong giờ làm việc)' });
  date.onchange = () => {
    if (!date.value) { viewError = 'Hạn là trường bắt buộc, không thể để trống.'; return render(); }
    const ms = new Date(date.value).getTime();
    if (!Rules.inWorkTime(ms)) { viewError = 'Hạn phải nằm trong giờ làm việc (' + WORK_HOURS_TEXT + '). Không lưu.'; return render(); }
    if (!confirm('Không tự ý sửa Hạn sau khi đã giao — hệ thống chấm theo hạn lúc giao.\nTrễ vì lý do khách quan thì báo PM/Trưởng nhóm chọn "Trễ do khách quan".\n\nVẫn đổi hạn của ' + t.key + '?')) return render();
    mutate(() => api.setDue(t.id, ms));
  };

  li.append(key, sum, badge, sel, date);
  if (!t.resolved) {
    const done = el('button', '', '✓');
    done.title = 'Hoàn thành (làm xong là đóng ngay)';
    done.onclick = () => confirm('Đánh dấu ' + t.key + ' là hoàn thành?' + lastWorkWarn(t)) && mutate(() => api.markDone(t.id));
    li.append(done);
  }
  return li;
}

// ---------- Chi tiết task ----------
const initials = n => (String(n || '?').trim().split(/\s+/).slice(-2).map(w => w[0]).join('') || '?').toUpperCase();
let meLogin = null, commentEd = null, detailFiles = [], imgCache = new Map();
// Ảnh trong mô tả/comment: tên file đính kèm (hoặc đường dẫn /api/files/… của YouTrack) -> data URL
Ed.setImageResolver(src => {
  let path = null;
  if (/^https?:\/\//.test(src)) { try { const u = new URL(src), b = new URL(settings.baseUrl); if (u.origin === b.origin) path = u.pathname + u.search; } catch { /* bỏ qua */ } }
  else if (src.startsWith('/')) path = src;
  else { const name = decodeURIComponent(src); const f = [...detailFiles].reverse().find(x => x.name === name); path = f?.url || null; }
  if (!path) return null;
  if (!imgCache.has(path)) imgCache.set(path, api.fetchImage(path).catch(() => null));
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
  $('#d-title').textContent = `${t.key} — ${t.summary}`;
  $('#d-meta').replaceChildren(el('small', '', 'Đang tải…'));
  $('#d-desc').textContent = '';
  $('#d-comments').replaceChildren();
  $('#d-links').replaceChildren();
  $('#d-msg').textContent = '';
  commentEd ||= Ed.createEditor($('#d-comment-box'), { placeholder: 'Viết comment… (Ctrl+Enter để gửi)', onSubmit: () => $('#d-comment-form').requestSubmit() });
  commentEd.clear();
  if (!$('#detail').open) $('#detail').showModal();
  $('#detail').scrollTop = 0;
  if (!meLogin) meLogin = (await api.getMe().catch(() => null))?.login;
  await loadDetail();
}
function commentCard(c) {
  const mine = meLogin && c.author?.login === meLogin;
  const name = c.author?.fullName || c.author?.login || '?';
  const box = el('div', 'cm');
  box.append(el('div', 'av', initials(name)));
  const main = el('div', 'cm-main');
  const head = el('div', 'cm-head');
  head.append(el('b', '', name), el('small', '', ' Commented ' + Ed.relTime(c.created) + (c.updated && c.updated - c.created > 2000 ? ' (đã sửa)' : '')));
  head.lastChild.title = new Date(c.created).toLocaleString('vi-VN');
  const acts = el('span', 'cm-acts');
  const mk = (txt, title, fn) => { const b = el('button', 'icon', txt); b.type = 'button'; b.title = title; b.onclick = fn; acts.append(b); return b; };
  const act = async fn => { try { await fn(); await loadDetail(); } catch (err) { $('#d-msg').textContent = 'Lỗi: ' + clean(err); } };
  mk('😀', 'Thả emoji', ev => Ed.pickEmoji(ev.currentTarget, em => act(() => api.addReaction(detailId, c.id, em))));
  const body = el('div', 'md');
  Ed.renderInto(body, c.text);
  if (mine) {
    mk('✏️', 'Sửa comment', () => {
      const holder = el('div'), edBox = el('div');
      holder.append(edBox);
      const ed = Ed.createEditor(edBox, { onSubmit: () => save.click() });
      ed.setMarkdown(c.text);
      const bar = el('div', 'actions');
      const save = el('button', 'primary', 'Lưu'), cancel = el('button', '', 'Hủy');
      save.type = cancel.type = 'button';
      save.onclick = () => ed.isEmpty() ? ($('#d-msg').textContent = 'Comment không được để trống.') : act(() => api.updateComment(detailId, c.id, ed.getMarkdown()));
      cancel.onclick = () => holder.replaceWith(body);
      bar.append(save, cancel);
      holder.append(bar);
      body.replaceWith(holder);
      ed.focus();
    });
    mk('🗑', 'Xóa comment', () => confirm('Xóa comment này? Không thể khôi phục.') && act(() => api.deleteComment(detailId, c.id)));
  }
  head.append(acts);
  main.append(head, body);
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
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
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
  const cells = [cell('Người báo cáo', d.reporter?.fullName || '?'), cell('Tạo lúc', fmtDateTime(d.created)), cell('Cập nhật', fmtDateTime(d.updated))];
  if (d.resolved) cells.push(cell('Đóng lúc', fmtDateTime(d.resolved), 'ok'));
  for (const f of d.customFields || []) {
    const t = fieldText(f);
    if (t == null) continue;
    const isDue = /^hạn$|due/i.test(f.name) && typeof f.value === 'number';
    cells.push(cell(f.name, t, isDue && !d.resolved && f.value < Date.now() ? 'over' : /^(trạng thái|state)$/i.test(f.name) ? 'state' : ''));
  }
  box.replaceChildren(...cells);
}
async function loadDetail() {
  try {
    const d = await api.taskDetail(detailId);
    renderMeta(d);
    const lk = $('#d-links');
    lk.replaceChildren();
    for (const l of d.links || []) {
      if (!l.issues?.length) continue;
      const label = l.direction === 'OUTWARD' ? l.linkType.sourceToTarget : l.linkType.targetToSource;
      const p = el('div', 'lk', label + ' (' + l.issues.filter(i => i.resolved).length + '/' + l.issues.length + ' đã đóng): ');
      l.issues.forEach((i, n) => {
        const a = el('a', 'ilink' + (i.resolved ? ' done' : ''), i.idReadable + ' — ' + i.summary);
        a.href = '#'; a.title = 'Mở chi tiết ' + i.idReadable + ' (giữ Ctrl để mở trên web)';
        a.onclick = ev => { ev.preventDefault(); if (ev.ctrlKey) api.openUrl(webUrl(i.idReadable)); else openDetail({ id: i.id, key: i.idReadable, summary: i.summary }, { push: true }); };
        p.append(a);
        if (n < l.issues.length - 1) p.append(document.createElement('br'));
      });
      lk.append(p);
    }
    detailFiles = [...(d.attachments || []), ...(d.comments || []).flatMap(c => c.attachments || [])];
    if (d.description) Ed.renderInto($('#d-desc'), d.description); else $('#d-desc').innerHTML = '<p class="muted">(Không có mô tả)</p>';
    $('#d-comments').replaceChildren(...(d.comments || []).filter(c => !c.deleted).sort((a, b) => a.created - b.created).map(commentCard));
    if (!(d.comments || []).some(c => !c.deleted)) $('#d-comments').textContent = 'Chưa có comment.';
  } catch (e) { $('#d-meta').replaceChildren(el('small', '', 'Lỗi: ' + clean(e))); }
}
$('#d-close').onclick = () => $('#detail').close();
$('#d-back').onclick = () => { const prev = detailStack.pop(); if (prev) openDetail(prev); };
$('#d-comment-cancel').onclick = () => commentEd?.clear();
$('#d-comment-form').onsubmit = async e => {
  e.preventDefault();
  if (!commentEd || commentEd.isEmpty()) { $('#d-msg').textContent = 'Hãy nhập nội dung comment.'; return; }
  try { await api.addComment(detailId, commentEd.getMarkdown()); commentEd.clear(); $('#d-msg').textContent = 'Đã gửi comment.'; await loadDetail(); }
  catch (err) { $('#d-msg').textContent = 'Lỗi: ' + clean(err); }
};
// Link trong nội dung (mô tả/comment) mở bằng trình duyệt ngoài, không điều hướng cửa sổ app
document.addEventListener('click', e => {
  const a = e.target.closest?.('.md a[href], .ed-vis a[href]');
  if (a && a.closest('.ed-vis') && !(e.ctrlKey || e.metaKey)) return; // trong ô soạn thảo: giữ Ctrl để mở link
  if (a) { e.preventDefault(); api.openUrl(a.getAttribute('href')); }
});
// ---------- Tabs, bộ lọc, tìm kiếm ----------
$$('header nav button').forEach(b => b.onclick = () => {
  $$('header nav button').forEach(x => x.classList.toggle('active', x === b));
  for (const s of ['tasks', 'new', 'settings']) $('#tab-' + s).hidden = s !== b.dataset.tab;
  if (b.dataset.tab === 'new') loadProjects();
});
$$('.filters button').forEach(b => b.onclick = () => {
  filter = b.dataset.f;
  $$('.filters button').forEach(x => x.classList.toggle('active', x === b));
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
  if (s.saved == null || !confirm(`Xóa bộ lọc “${s.name}”?`)) return;
  settings = await api.saveSettings({ savedQueries: settings.savedQueries.filter((_, i) => i !== s.saved) });
  source = 'mine';
  renderSources();
  render();
};

// ---------- Tạo task (form động theo custom field của dự án + kiểm tra theo quy định) ----------
let projFields = [], newMe = null;
const norm = n => String(n).toLowerCase();
const HELP = {
  'tình trạng hạn': 'Hệ thống tự điền, thường để trống.', 'hoàn thành lúc': 'Hệ thống tự điền khi đóng việc, thường để trống.', 'số lần mở lại': 'Hệ thống tự tính, thường để trống.',
  'hạn lúc giao': 'Hệ thống tự điền, thường để trống.', 'số lần dời hạn': 'Hệ thống tự tính, thường để trống.',
  'estimation': 'Tối đa 6 giờ, ví dụ 2h hoặc 1h 30m. Việc cha và Bug không bắt buộc.',
  'hạn': 'Phải trong giờ làm việc (' + WORK_HOURS_TEXT + ').',
  'ngoài kế hoạch': 'Chọn Có khi việc phát sinh ngoài kế hoạch tháng.',
  'trễ do khách quan': 'Chỉ PM, Trưởng nhóm, Trưởng bộ phận chọn — người khác chọn thì không được tính.',
  'người gây lỗi': 'PM/Trưởng nhóm điền sau khi phân tích nguyên nhân (chỉ với Bug).',
  'qa phụ trách': 'QA điền với Bug.', 'mức độ lỗi': 'QA điền với Bug.', 'môi trường lỗi': 'QA điền với Bug: Production hoặc Kiểm thử.',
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
  } catch (e) { $('#n-msg').textContent = 'Không tải được danh sách dự án: ' + clean(e); }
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

function fieldEl(f, i) {
  const label = el('label', '', f.name + (f.required || forced(f) ? ' *' : ''));
  let c;
  if (f.kind === 'select' || f.kind === 'user') {
    c = el('select');
    if (f.multi) { c.multiple = true; c.size = 4; }
    else if (!f.required || !f.defaults.length) c.add(new Option(f.required ? '— chọn —' : '— chưa có —', ''));
    let want = f.defaults;
    if (!want.length && norm(f.name) === 'assignee' && newMe && f.options.some(o => o.value === newMe.login)) want = [newMe.login]; // mặc định giao cho mình
    f.options.forEach(o => { const on = want.includes(o.value); c.add(new Option(o.label, o.value, on, on)); });
  } else if (f.kind === 'text') {
    c = el('textarea'); c.rows = 3;
  } else {
    c = el('input');
    c.type = { date: 'date', datetime: 'datetime-local', number: 'number' }[f.kind] || 'text';
    if (f.kind === 'number') c.step = 'any';
    if (f.kind === 'period') c.placeholder = 'vd: 1h 30m, 2h';
    if (norm(f.name) === 'hạn') c.value = nextDefaultDue();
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
    b.title = 'Bỏ file này';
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
const descEd = Ed.createEditor($('#n-desc-box'), { placeholder: 'Yêu cầu, tài liệu liên quan… Có thể kéo thả hoặc dán (Ctrl+V) ảnh/file vào đây', onFiles: addFiles });

// Điền mô tả mẫu nếu ô mô tả đang trống hoặc vẫn là đoạn app điền trước đó (người dùng chưa sửa gì)
function setAutoDesc(text) {
  const cur = descEd.getMarkdown().trim();
  if (cur && cur !== autoDesc.trim()) return;
  descEd.setMarkdown(text);
  autoDesc = descEd.getMarkdown(); // dạng đã chuẩn hóa, để so sánh đúng với nội dung người dùng chưa sửa
}

// Yêu cầu bắt buộc của loại việc đang chọn theo server (nếu đã dò được)
const reqNow = () => { const t = ctl('Loại việc')?.value; return reqMap && reqMap[t] ? reqMap[t] : null; };
const isReq = f => { const r = reqNow(); return f.required || (r ? r.fields.some(n => norm(n) === norm(f.name)) : forced(f) && !(norm(f.name) === 'estimation' && ($('#n-isparent').checked || ctl('Loại việc')?.value === 'Bug'))); };

// Gợi ý theo Loại việc / dự án (Bug, việc cha, GAME)
function refreshHint() {
  const tp = ctl('Loại việc'), type = tp ? tp.value : '', lines = [];
  projFields.forEach((f, i) => { // dấu * theo yêu cầu thật của server
    const t = $('#n-fields [data-i="' + i + '"]')?.parentElement?.firstChild;
    if (t && t.nodeType === 3) t.nodeValue = f.name + (isReq(f) ? ' *' : '');
  });
  const sv = reqNow();
  if (sv) lines.push('Theo hệ thống YouTrack, loại "' + type + '" bắt buộc: ' + sv.fields.join(', ') + (sv.notes.length ? '; ' + sv.notes.join('; ') : '') + '.');
  if (type === 'Bug') {
    lines.push('Báo lỗi: mô tả ghi đủ các bước tái hiện, kết quả thực tế, kết quả mong muốn, kèm ảnh hoặc video. Điền Mức độ lỗi, Môi trường lỗi, QA phụ trách (QA điền); Estimation không bắt buộc; Người gây lỗi do PM/Trưởng nhóm điền sau. Tạo trong đúng dự án của sản phẩm bị lỗi.');
    setAutoDesc(BUG_TEMPLATE);
  } else setAutoDesc(projTemplate);
  if ($('#n-isparent').checked) lines.push('Việc cha: Loại việc nên là Feature, Hạn là hạn tổng, để trống Estimation. Sau đó tạo các việc con (mỗi việc tối đa 6 giờ, hạn không sau hạn việc cha). Việc cha đã có việc con thì không tính KI.');
  if (projShort() === 'GAME') lines.push('Dự án GAME: mỗi việc phải chọn đúng một Game và đúng một Thị trường.');
  showHint(lines.join('\n'));
}

async function loadFields() {
  const box = $('#n-fields');
  box.textContent = 'Đang tải field của dự án…';
  projFields = [];
  try {
    const [fields, me] = await Promise.all([api.projectFields($('#n-project').value), api.getMe().catch(() => null)]);
    newMe = me;
    projFields = fields;
    projTemplate = ''; reqMap = null;
    const pid = $('#n-project').value;
    api.projectRequirements(pid).then(map => { if (pid === $('#n-project').value) { reqMap = map && Object.keys(map).length ? map : null; refreshHint(); } }).catch(() => {}); // dò field bắt buộc từ server, chạy nền
    api.projectTemplate($('#n-project').value).then(t => { projTemplate = t || ''; refreshHint(); }).catch(() => {}); // mô tả mẫu như web, tải song song
    box.replaceChildren(...fields.map((f, i) => fieldEl(f, i)));
    const tp = ctl('Loại việc');
    if (tp) tp.onchange = refreshHint;
    refreshHint();
    loadParents();
  } catch (e) { box.textContent = 'Không tải được field của dự án: ' + clean(e); }
}
// Danh sách việc cha để chọn: các việc chưa đóng trong dự án đang chọn; Feature (loại việc cha theo quy định) xếp lên đầu
async function loadParents() {
  const sel = $('#n-parent'), keep = sel.value;
  sel.replaceChildren(new Option('— không (việc độc lập) —', ''));
  const short = projShort();
  if (!short) return;
  try {
    const list = (await api.queryTasks('project: {' + short + '} #Unresolved')).sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
    const mk = t => { const o = new Option(t.key + ' — ' + t.summary + (t.due ? ' (hạn ' + new Date(t.due).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ')' : ''), t.key); if (t.due) o.dataset.due = t.due; return o; };
    const feat = list.filter(t => String(t.type).toLowerCase() === 'feature'), rest = list.filter(t => String(t.type).toLowerCase() !== 'feature');
    for (const [label, items] of [['Feature (thường là việc cha)', feat], ['Việc khác', rest]]) {
      if (!items.length) continue;
      const g = document.createElement('optgroup');
      g.label = label;
      g.append(...items.map(mk));
      sel.append(g);
    }
    if (!list.length) sel.options[0].text = '— dự án chưa có việc nào đang mở —';
    if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
  } catch (e) { sel.options[0].text = '— không tải được danh sách việc cha —'; }
}

$('#n-project').onchange = loadFields; // loadFields cũng nạp lại danh sách việc cha
$('#n-isparent').onchange = () => {
  const tp = ctl('Loại việc');
  if ($('#n-isparent').checked && tp && [...tp.options].some(o => o.value === 'Feature')) tp.value = 'Feature';
  if ($('#n-isparent').checked) $('#n-parent').value = '';
  refreshHint();
};

function readFields() {
  return projFields.map((f, i) => {
    const c = $('#n-fields [data-i="' + i + '"]');
    if (!c) return { name: f.name, ft: f.ft, value: null };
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
  const isParent = $('#n-isparent').checked, type = val('Loại việc');
  const sv = reqMap && reqMap[type];
  let need;
  if (sv) need = sv.fields.filter(n => !(isParent && norm(n) === 'estimation')); // đã đồng bộ từ server
  else {
    need = ['Loại việc', 'Assignee', 'Hạn', ...(isParent || type === 'Bug' ? [] : ['Estimation'])];
    if (type === 'Bug') need.push('Mức độ lỗi', 'Môi trường lỗi', 'QA phụ trách');
  }
  for (const note of sv?.notes || []) { // yêu cầu dạng văn bản của workflow: tiêu đề tối thiểu N ký tự, mô tả không để trống
    const min = /tiêu đề.*?(\d+)\s*ký tự/i.exec(note);
    if (min && $('#n-summary').value.trim().length < Number(min[1])) errs.push('Tiêu đề phải có ít nhất ' + min[1] + ' ký tự, ghi rõ làm gì cho hệ thống nào.');
    if (/^mô tả/i.test(note) && descEd.isEmpty()) errs.push('Mô tả không được để trống (điền các mục trong khung mẫu).');
  }
  for (const n of need) if (projFields.some(f => norm(f.name) === norm(n)) && empty(val(n))) errs.push('Thiếu trường bắt buộc: ' + n + '.');
  const due = val('Hạn');
  if (!empty(due) && !Rules.inWorkTime(due)) errs.push('Hạn phải nằm trong giờ làm việc (' + WORK_HOURS_TEXT + ').');
  const est = val('Estimation');
  if (!isParent && !empty(est)) {
    const m = Rules.parseEstimateMin(est);
    if (Number.isNaN(m)) errs.push('Estimation không đúng định dạng (ví dụ 2h hoặc 1h 30m).');
    else if (m > Rules.MAX_ESTIMATE_MIN) errs.push('Estimation tối đa 6 giờ. Việc lớn hơn hãy tạo việc cha rồi chia thành các việc con.');
    else if (m <= 0) errs.push('Estimation phải lớn hơn 0.');
  }
  if (projShort() === 'GAME') {
    for (const n of ['Game', 'Thị trường']) if (projFields.some(f => norm(f.name) === norm(n)) && [].concat(val(n) || []).filter(Boolean).length !== 1) errs.push('Dự án GAME: phải chọn đúng một ' + n + '.');
  }
  const po = $('#n-parent').selectedOptions[0], pk = $('#n-parent').value;
  if (pk && po?.dataset.due && !empty(due) && due > Number(po.dataset.due)) {
    errs.push('Hạn của việc con không được sau hạn việc cha ' + pk + ' (' + new Date(Number(po.dataset.due)).toLocaleString('vi-VN') + ').');
  }
  return errs;
}

$('#new-form').onsubmit = async e => {
  e.preventDefault();
  $('#n-msg').textContent = 'Đang kiểm tra…';
  const fields = readFields();
  const errs = await validateNew(fields);
  if (errs.length) { showErrors(errs.join('\n')); $('#n-msg').textContent = ''; return; }
  showErrors('');
  $('#n-msg').textContent = 'Đang tạo…';
  try {
    const files = await Promise.all(attachments.map(async a => ({ name: a.name, type: a.type, data: await a.file.arrayBuffer() })));
    data = await api.createTask({
      projectId: $('#n-project').value, summary: $('#n-summary').value.trim(), description: descEd.getMarkdown(),
      fields, assignMe: !projFields.some(f => norm(f.name) === 'assignee'), parentKey: $('#n-parent').value, files,
    });
    $('#n-summary').value = '';
    descEd.clear();
    $('#n-parent').value = '';
    $('#n-isparent').checked = false;
    attachments = [];
    renderFiles();
    await loadFields(); // đồng thời nạp lại danh sách việc cha (có thể vừa tạo việc cha mới)
    $('#n-msg').textContent = 'Đã tạo task.';
    render();
  } catch (err) { $('#n-msg').textContent = ''; showErrors('Lỗi: ' + clean(err)); }
};

// ---------- Cài đặt ----------
const map = {
  baseUrl: '#s-url', dueField: '#s-due', stateField: '#s-statef', doneState: '#s-done',
  checkMinutes: '#s-check', warnWorkHours: '#s-warnw', remindMinutes: '#s-remind', snoozeMinutes: '#s-snooze',
  summaryTime: '#s-sumt', staleDays: '#s-staled', inProgressStates: '#s-inprog',
  checkTimes: '#s-checkt', preCheckMinutes: '#s-pre', kiTypes: '#s-kitypes', holdStates: '#s-hold',
};
const checks = {
  notifyNoTask: '#s-nonotask', notifyDue: '#s-notifydue', autoStart: '#s-auto', popupAlerts: '#s-popup', notifyEvents: '#s-events', notifyNewTask: '#s-newtask', notifyBug: '#s-bug', notifyReopen: '#s-reopen',
  notifyDueChange: '#s-duechg', notifyComment: '#s-comment', eventsOnlyWorkHours: '#s-evwh',
  notifyBriefing: '#s-brief', notifyStale: '#s-stale', debugLog: '#s-debuglog', autoUpdate: '#s-autoupdate',
};

function renderLeave() {
  const ul = $('#lv-list');
  ul.replaceChildren(...(settings.leave || []).map((r, i) => {
    const li = el('li', '', '🏖 ' + r.from + (r.to && r.to !== r.from ? ' → ' + r.to : ''));
    const b = el('button', '', 'Xóa');
    b.type = 'button';
    b.onclick = async () => { settings = await api.saveSettings({ leave: settings.leave.filter((_, k) => k !== i) }); renderLeave(); render(); };
    li.append(b);
    return li;
  }));
  if (!settings.leave?.length) ul.textContent = 'Chưa có ngày nghỉ nào.';
}
$('#lv-add').onclick = async () => {
  const from = $('#lv-from').value, to = $('#lv-to').value || from;
  if (!from || to < from) { $('#s-msg').textContent = 'Chọn khoảng ngày nghỉ hợp lệ.'; return; }
  settings = await api.saveSettings({ leave: [...(settings.leave || []), { from, to }].sort((a, b) => a.from.localeCompare(b.from)) });
  $('#lv-from').value = $('#lv-to').value = '';
  renderLeave();
  render();
};

function fillSettings() {
  renderLeave();
  for (const [k, s] of Object.entries(map)) $(s).value = settings[k] ?? '';
  for (const [k, s] of Object.entries(checks)) $(s).checked = !!settings[k];
  $('#s-token').placeholder = settings.hasToken ? '•••••••• (đã lưu — để trống nếu giữ nguyên)' : 'Dán permanent token';
}
function readSettings() {
  const o = { token: $('#s-token').value.trim() };
  for (const [k, s] of Object.entries(map)) o[k] = $(s).type === 'number' ? Number($(s).value) : $(s).value.trim();
  for (const [k, s] of Object.entries(checks)) o[k] = $(s).checked;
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
    $('#s-msg').textContent = 'Đã lưu.';
    $('#n-project').replaceChildren();
    data = await api.getTasks();
    states = await api.listStates();
    render();
  } catch (err) { $('#s-msg').textContent = 'Lỗi: ' + clean(err); }
};
$('#s-test').onclick = async () => {
  $('#s-msg').textContent = 'Đang kiểm tra…';
  try { $('#s-msg').textContent = await api.testConnection(readSettings()); }
  catch (err) { $('#s-msg').textContent = 'Lỗi: ' + clean(err); }
};

api.onTasks(async d => { data = d; await loadView(); render(); }); // loadView bỏ qua khi đang xem 'Task của tôi'; các nguồn khác (bộ lọc, quá hạn, cả task đã xong) cũng tự nạp lại
window.addEventListener('focus', () => api.refresh()); // mở lại cửa sổ từ khay/thông báo thì lấy dữ liệu mới ngay
setInterval(render, 60e3); // cập nhật nhãn quá hạn theo thời gian
(async () => {
  settings = await api.getSettings();
  Theme.apply(settings.ui);
  fillSettings();
  paintUi();
  renderSources();
  data = await api.getTasks();
  render();
  if (!settings.hasToken) $$('header nav button')[2].click();
  else api.listStates().then(s => { states = s; render(); });
})();

// ---------- Log ----------
async function refreshLogInfo() {
  try {
    const i = await api.logInfo();
    const size = i.bytes >= 1048576 ? (i.bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(i.bytes / 1024)) + ' KB';
    $('#log-info').textContent = i.files + ' file, ' + size + ' · đang ' + (i.enabled ? 'GHI CHI TIẾT' : 'chỉ ghi lỗi');
  } catch { /* chưa sẵn sàng */ }
}
$('#log-export').onclick = async () => {
  try { const p = await api.logExport(); $('#s-msg').textContent = p ? 'Đã lưu log: ' + p : ''; } catch (e) { $('#s-msg').textContent = 'Lỗi: ' + clean(e); }
};
$('#log-open').onclick = () => api.logOpen();
$('#log-clear').onclick = async () => { if (confirm('Xóa toàn bộ file log?')) { await api.logClear(); refreshLogInfo(); } };
$$('header nav button').forEach(b => b.addEventListener('click', () => b.dataset.tab === 'settings' && refreshLogInfo()));
// lỗi JavaScript trong giao diện cũng ghi vào log
window.addEventListener('error', e => api.logClient('error', 'JS error: ' + e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
window.addEventListener('unhandledrejection', e => api.logClient('error', 'Promise lỗi: ' + (e.reason?.message || e.reason)));

// ---------- Cập nhật ----------
function showUpdate(s) {
  const bar = $('#update-bar'), btn = $('#update-btn'), txt = $('#update-text');
  const info = {
    idle: '', checking: 'Đang kiểm tra bản mới…', uptodate: 'Bạn đang dùng bản mới nhất (' + s.current + ').',
    available: 'Có bản mới ' + s.version + ' (đang dùng ' + s.current + ').', downloading: 'Đang tải bản ' + s.version + '… ' + (s.percent || 0) + '%',
    ready: 'Đã tải xong bản ' + s.version + '.', error: 'Không kiểm tra được cập nhật: ' + (s.error || ''),
  }[s.status] || '';
  $('#upd-info').textContent = info;
  const show = ['available', 'downloading', 'ready'].includes(s.status) && $('#update-bar').dataset.hide !== s.version + s.status;
  bar.hidden = !show;
  btn.hidden = s.status === 'downloading';
  txt.textContent = info;
  if (s.status === 'ready') { btn.textContent = 'Khởi động lại để cập nhật'; btn.onclick = () => api.updateInstall(); }
  if (s.status === 'available') { btn.textContent = 'Tải bản mới'; btn.onclick = () => api.updateDownload(); }
  $('#update-later').onclick = () => { bar.dataset.hide = s.version + s.status; bar.hidden = true; };
}
api.onUpdate(showUpdate);
api.updateState().then(s => {
  showUpdate(s);
  $('#upd-help').textContent = s.auto
    ? 'Bản mới được tải ngầm; bạn chỉ cần bấm "Khởi động lại để cập nhật". Đang dùng phiên bản ' + s.current + '.'
    : 'Trên hệ điều hành này app chưa tự cài được bản mới (app chưa ký số): app báo khi có bản mới và mở trang tải. Đang dùng phiên bản ' + s.current + '.';
});
$('#upd-check').onclick = () => api.updateCheck();

// Bấm vào ảnh để xem cỡ gốc / thu nhỏ lại
document.addEventListener('click', e => { const i = e.target.closest?.('.md img.md-img'); if (i && i.src && i.classList.contains('md-img') && !i.classList.contains('broken')) openLightbox(i.src, i.alt); });
function openLightbox(src, alt) {
  const dlg = $('#lightbox'), img = $('#lb-img');
  img.src = src; img.alt = alt || '';
  img.classList.remove('actual');
  $('#lb-hint').textContent = 'Bấm vào ảnh để xem cỡ gốc · Esc hoặc bấm nền để đóng';
  dlg.showModal();
}
$('#lb-img').onclick = e => { e.stopPropagation(); const a = $('#lb-img').classList.toggle('actual'); $('#lb-hint').textContent = a ? 'Đang xem cỡ gốc (cuộn để di chuyển) · bấm lại để vừa khung' : 'Bấm vào ảnh để xem cỡ gốc · Esc hoặc bấm nền để đóng'; };
$('#lightbox').onclick = e => { if (e.target.id !== 'lb-img') $('#lightbox').close(); };
$('#lb-close').onclick = () => $('#lightbox').close();

// ---------- Cài đặt: mục con ----------
function showSec(sec) {
  $$('.setnav button').forEach(b => b.classList.toggle('active', b.dataset.sec === sec));
  $$('.sset').forEach(s => { s.hidden = s.dataset.sec !== sec; });
  if (sec === 'log') refreshLogInfo();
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
async function setUi(patch) {
  settings.ui = { ...uiNow(), ...patch };
  Theme.apply(settings.ui);
  paintUi();
  try { await api.saveUi(settings.ui); } catch (e) { $('#s-msg').textContent = 'Lỗi lưu giao diện: ' + clean(e); }
}
for (const [k, c] of Object.entries(Theme.ACCENTS)) {
  const b = el('button'); b.type = 'button'; b.dataset.v = k; b.title = k; b.style.background = c;
  b.onclick = () => setUi({ accent: k });
  $('#ui-accent').append(b);
}
for (const [k, [name]] of Object.entries(Theme.FONTS)) $('#ui-font').add(new Option(name, k));
$$('#ui-theme button').forEach(b => b.onclick = () => setUi({ theme: b.dataset.v }));
$('#ui-font').onchange = e => setUi({ font: e.target.value });
$('#ui-fs').oninput = e => { $('#ui-fs-val').textContent = e.target.value + ' px'; Theme.apply({ ...uiNow(), fontSize: Number(e.target.value) }); };
$('#ui-fs').onchange = e => setUi({ fontSize: Number(e.target.value) });
$('#ui-compact').onchange = e => setUi({ compact: e.target.checked });
$('#ui-reset').onclick = () => setUi({ ...Theme.DEFAULTS });
paintUi();
