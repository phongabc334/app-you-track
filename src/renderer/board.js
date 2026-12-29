// Tab "Bảng": mọi việc đang mở dạng cột như Jira. Cột lấy từ bảng Agile của YouTrack; kéo thẻ sang cột khác để đổi trạng thái.
(() => {
  const FALLBACK = [['new'], ['prog', 'reopen'], ['test'], ['hold'], ['done', 'cancel']]; // chưa có bảng Agile nào: gom trạng thái theo nhóm màu
  const RELOAD_MS = 60e3;
  const tab = $('#tab-board'), visible = () => !tab.hidden;
  let boards = null, allProjects = null, tasks = [], loadedAt = 0, seq = 0, loading = false, dragging = null, stale = false;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('board') || '{}'); } catch { /* dữ liệu hỏng: dùng mặc định */ }
  const view = { board: saved.board || '', mine: !!saved.mine, proj: saved.proj || '', over: false, who: '', range: saved.range || 'week', from: saved.from || '', to: saved.to || '' };
  const save = () => localStorage.setItem('board', JSON.stringify({ board: view.board, mine: view.mine, proj: view.proj, range: view.range, from: view.from, to: view.to }));

  // ---------- Lọc theo ngày ----------
  // Mặc định là tuần hiện tại (thứ Hai → Chủ nhật). Việc thuộc khoảng nào tính theo hạn; việc không có hạn thì tính theo ngày cập nhật.
  // [from, to) tính bằng ms; null = không giới hạn
  function rangeBounds(now = Date.now()) {
    const day = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d; };
    const monday = day(now); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
    if (view.range === 'week') return [monday.getTime(), add(monday, 7).getTime()];
    if (view.range === 'lastweek') return [add(monday, -7).getTime(), monday.getTime()];
    if (view.range === 'month') { const d = day(now); return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()]; }
    if (view.range === 'custom') {
      const f = view.from ? new Date(view.from + 'T00:00:00').getTime() : null, t = view.to ? add(new Date(view.to + 'T00:00:00'), 1).getTime() : null;
      return [Number.isNaN(f) ? null : f, Number.isNaN(t) ? null : t];
    }
    return [null, null];
  }
  const inRange = t => {
    const [from, to] = rangeBounds();
    if (from == null && to == null) return true;
    const at = t.due != null ? deadline(t.due) : t.updated;
    return (from == null || at >= from) && (to == null || at < to);
  };
  const board = () => boards?.find(b => b.id === view.board) || boards?.[0] || null;

  function showError(text) {
    $('#b-msg').hidden = !text;
    $('#b-msg').textContent = text || '';
  }

  // ---------- Cột ----------
  // "Fixed - Chưa build" + "Fixed - Đã build" -> tên cột "Fixed"; còn lại lấy trạng thái đầu tiên
  const short = (s, name) => (s.startsWith(name + ' - ') ? s.slice(name.length + 3) : s);
  function colName(states) {
    const head = states[0].split(' - ')[0];
    return states.length > 1 && states.every(s => s.startsWith(head + ' - ')) ? head : states[0];
  }
  function columns() {
    const b = board();
    if (b) {
      const cols = b.columns.map(c => ({ ...c, name: colName(c.states) })), known = new Set(cols.flatMap(c => c.states));
      const rest = [...new Set(tasks.map(t => t.state).filter(s => !known.has(s)))];
      return rest.length ? [...cols, { name: tr('board.otherStates'), states: rest, fixed: true }] : cols; // việc có trạng thái ngoài bảng: vẫn hiện, không cho thả vào
    }
    const states = [...new Set([...tasks.map(t => t.state), ...Object.values(projStates).flat()])].filter(Boolean);
    return FALLBACK.map(tones => ({ states: states.filter(s => tones.includes(stateTone(s))), resolved: tones[0] === 'done' }))
      .filter(c => c.states.length).map(c => ({ ...c, name: c.states[0] }));
  }

  // ---------- Đổi trạng thái ----------
  // Trạng thái hợp lệ theo từng dự án; dùng chung bộ nhớ với danh sách Task
  async function statesOf(t) {
    if (!projStates[t.project]) projStates[t.project] = await api.taskStates(t.id, t.project);
    return projStates[t.project];
  }
  async function change(t, state, { ask }) {
    const resolved = isResolvedName(state) || columns().some(c => c.resolved && c.states.includes(state));
    const warn = resolved && data.tasks.some(x => x.id === t.id) ? lastWorkWarn(t) : '';
    if (resolved && (ask || warn) && !confirm(tr('list.confirmState', t.key, state) + warn)) return;
    const from = t.state;
    t.state = state; // hiện ngay ở cột mới; server từ chối thì trả về chỗ cũ
    t.saving = true;
    showError('');
    paint();
    try {
      data = await api.setState(t.id, state);
      render();
      await load();
    } catch (e) {
      const cur = tasks.find(x => x.id === t.id) || t;
      cur.state = from;
      cur.saving = t.saving = false;
      showError(tr('board.moveFailed', t.key, state, clean(e)));
      paint();
    }
  }
  function choose(t, states) {
    $('#bd-title').textContent = tr('board.chooseState', t.key);
    $('#bd-list').replaceChildren(...states.map(s => {
      const b = el('button', 'bd-opt', s);
      b.type = 'button';
      b.dataset.tone = stateTone(s);
      b.onclick = () => { $('#bdlg').close(); change(t, s, { ask: false }); };
      return b;
    }));
    $('#bdlg').showModal();
  }
  async function pickState(t, only) {
    try {
      const own = await statesOf(t), list = (only || own).filter(s => s !== t.state && own.includes(s));
      if (!list.length) showError(tr('board.noState', t.projectName || t.project, only ? only.join(', ') : ''));
      else if (only && list.length === 1) change(t, list[0], { ask: true });
      else choose(t, list);
    } catch (e) { showError(tr('common.error', clean(e))); }
  }
  $('#bd-cancel').onclick = () => $('#bdlg').close();

  // ---------- Vẽ ----------
  function face(u) {
    const a = el('span', 'b-av', initials(u.name));
    a.style.background = colorOf(u.login || u.name);
    a.title = u.name;
    paintAvatar(a, u.avatar);
    return a;
  }
  const isMine = t => (t.assignees || []).some(u => u.login === myLogin);
  function dueText(t, k) {
    if (t.due == null) return tr('list.noDue');
    const d = new Date(deadline(t.due)), today = new Date().toDateString() === d.toDateString();
    const day = d.toLocaleDateString(I18n.locale(), { day: '2-digit', month: '2-digit' }), time = p2(d.getHours()) + ':' + p2(d.getMinutes());
    const when = today ? (dateOnly(t.due) ? tr('board.today') : tr('board.todayAt', time)) : day;
    return k === 'over' ? tr('board.overdueAt', when) : today ? when : tr('common.dueAt', when);
  }
  function card(t, col) {
    const k = kind(t), li = el('li', 'b-card ' + k + (t.saving ? ' saving' : ''));
    const chip = (text, cls = '') => { const c = el('span', 'b-chip ' + cls, text); chips.append(c); return c; };
    li.draggable = !t.saving;
    li.dataset.key = t.key;
    const title = el('button', 'b-title', t.summary);
    title.type = 'button';
    title.title = tr('list.viewDetail');
    const chips = el('div', 'b-chips');
    if (t.type) chip(t.type, /bug/i.test(t.type) ? 'bug' : 'type');
    chip(dueText(t, k), k);
    if (!t.resolved && t.due != null) chips.append(countdown(deadline(t.due), 'b-chip'));
    if (col.states.length > 1 || col.fixed) chip(short(t.state, col.name)).dataset.tone = stateTone(t.state);
    const miss = Rules.missingKI(t).filter(n => n !== 'Hạn');
    if (miss.length) chip(tr('board.missing', miss.map(n => I18n.field(n)).join(', ')), 'soon');
    if (t.kids) chip(tr('board.subtasks', t.kidsDone, t.kids));
    if (t.parentKeys?.length) chip('↳ ' + t.parentKeys[0]).title = tr('list.childOf', t.parentKeys[0]);
    const foot = el('div', 'b-foot'), people = el('span', 'b-who');
    people.append(...(t.assignees || []).slice(0, 3).map(face));
    const more = el('button', 'b-more', '⋯');
    more.type = 'button';
    more.title = tr('list.changeState');
    more.setAttribute('aria-label', tr('list.changeState') + ' ' + t.key);
    more.onclick = e => { e.stopPropagation(); if (!t.saving) pickState(t); };
    foot.append(el('b', 'b-key', t.key), el('span', '', fmtEst(t.estMin)), people, more);
    li.append(title, chips, foot);
    li.onclick = () => openDetail(t);
    li.ondragstart = e => { dragging = t; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.key); li.classList.add('drag'); tab.classList.add('dragging'); };
    li.ondragend = () => { dragging = null; li.classList.remove('drag'); tab.classList.remove('dragging'); $$('.b-col.over').forEach(x => x.classList.remove('over')); if (stale) { stale = false; paint(); } };
    return li;
  }
  function column(col, list) {
    const s = el('section', 'b-col');
    s.dataset.tone = col.fixed ? 'cancel' : stateTone(col.states[0]);
    s.setAttribute('aria-label', col.name);
    const head = el('div', 'b-head'), mins = list.reduce((n, t) => n + (t.estMin || 0), 0);
    head.append(el('h3', '', col.name), el('b', 'b-count', String(list.length)), el('span', 'b-hours', mins ? fmtEst(mins) : ''));
    if (!list.length) head.querySelector('.b-count').textContent = '0';
    const note = [col.states.length > 1 ? col.states.map(x => short(x, col.name)).join(', ') : '', col.resolved ? tr('board.doneRecent') : ''].filter(Boolean).join(' · ');
    const ul = el('ul');
    ul.append(...list.map(t => card(t, col)));
    s.append(head, el('small', 'b-note', note || ' '), ul);
    if (!col.fixed) {
      const can = () => dragging && !col.states.includes(dragging.state);
      s.ondragover = e => { if (can()) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; s.classList.add('over'); } };
      s.ondragleave = e => { if (!s.contains(e.relatedTarget)) s.classList.remove('over'); };
      s.ondrop = e => { e.preventDefault(); s.classList.remove('over'); if (can()) pickState(dragging, col.states); };
    }
    return s;
  }
  // Avatar lọc theo người: hiện vừa bề rộng, dư thì nút "…" mở danh sách những người còn lại
  const idOf = u => u.login || u.name;
  const pick = u => { view.who = view.who === idOf(u) ? '' : idOf(u); view.mine = false; save(); paint(); };
  const FACE_W = 34; // avatar 26 + viền 8
  function paintPeople(people, open) {
    const box = $('#b-people'), pop = $('#b-more-people'), fit = Math.max(2, Math.floor((box.clientWidth - 6) / FACE_W));
    const btn = (u, cls) => {
      const b = el('button', cls);
      b.type = 'button';
      b.title = u.name;
      b.setAttribute('aria-label', u.name);
      b.setAttribute('aria-pressed', String(view.who === idOf(u)));
      b.append(face(u));
      b.onclick = () => { if (pop.matches(':popover-open')) pop.hidePopover(); pick(u); };
      return b;
    };
    let shown = people, rest = [];
    if (people.length > fit) {
      shown = people.slice(0, fit - 1);
      const sel = people.find(u => idOf(u) === view.who);
      if (sel && !shown.includes(sel)) shown[shown.length - 1] = sel; // người đang lọc luôn nhìn thấy
      rest = people.filter(u => !shown.includes(u));
    }
    box.replaceChildren(...shown.map(u => btn(u, 'b-face')));
    if (!rest.length) { if (pop.matches(':popover-open')) pop.hidePopover(); return; }
    const more = el('button', 'b-dots', '…');
    more.type = 'button';
    more.title = tr('board.morePeople', rest.length);
    more.setAttribute('aria-label', more.title);
    more.popoverTargetElement = pop;
    box.append(more);
    pop.replaceChildren(...rest.map(u => {
      const b = btn(u, 'b-person'), n = open.filter(t => (t.assignees || []).some(a => idOf(a) === idOf(u))).length;
      b.append(el('span', '', u.name), el('small', '', tr('board.openCount', n)));
      return b;
    }));
  }
  $('#b-more-people').addEventListener('beforetoggle', e => {
    const dots = $('#b-people .b-dots');
    if (e.newState !== 'open' || !dots) return;
    const r = dots.getBoundingClientRect();
    e.target.style.top = r.bottom + 6 + 'px';
    e.target.style.left = Math.max(8, Math.min(r.left, innerWidth - 276)) + 'px';
  });
  let fitTimer = 0;
  addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(paint, 120); });
  function paint() {
    if (!visible()) return;
    if (dragging) { stale = true; return; } // đang kéo thẻ: đợi thả xong mới vẽ lại
    const b = board(), sel = $('#b-board');
    sel.hidden = !(boards?.length > 1);
    sel.replaceChildren(...(boards || []).map(x => new Option(x.name, x.id)));
    if (b) sel.value = b.id;

    // mọi dự án xem được, kể cả dự án chưa có việc nào
    const projects = [...new Map([...(allProjects || []).filter(p => !p.archived).map(p => [p.shortName, p.name]), ...tasks.map(t => [t.project, t.projectName || t.project])]).entries()].sort((x, y) => x[1].localeCompare(y[1]));
    const ps = $('#b-proj');
    ps.replaceChildren(new Option(tr('list.allProjects'), ''), ...projects.map(([k, n]) => new Option(`${n} (${k})`, k)));
    ps.value = projects.some(([k]) => k === view.proj) ? view.proj : '';

    const inProj = tasks.filter(t => !ps.value || t.project === ps.value);
    const scoped = view.over ? inProj : inProj.filter(inRange); // đang xem "Quá hạn" thì hiện hết việc quá hạn, không giới hạn ngày
    const people = [...new Map(scoped.flatMap(t => t.assignees || []).map(u => [u.login || u.name, u])).values()].sort((x, y) => x.name.localeCompare(y.name));
    if (!people.some(u => (u.login || u.name) === view.who)) view.who = '';
    const open = scoped.filter(t => !t.resolved);
    paintPeople(people, open);

    const q = $('#b-search').value.trim().toLowerCase();
    for (const [id, on, n] of [['mine', view.mine, open.filter(isMine).length], ['over', view.over, inProj.filter(t => !t.resolved && kind(t) === 'over').length]]) {
      $('#b-c-' + id).textContent = n;
      $('#b-' + id).classList.toggle('active', on);
      $('#b-' + id).setAttribute('aria-pressed', String(on));
    }
    const rows = scoped.filter(t => (!view.mine || isMine(t)) && (!view.over || kind(t) === 'over') && (!view.who || (t.assignees || []).some(u => (u.login || u.name) === view.who)) && (!q || (t.key + ' ' + t.summary).toLowerCase().includes(q)))
      .sort((x, y) => (x.resolved && y.resolved ? y.resolved - x.resolved : (x.due ?? Infinity) - (y.due ?? Infinity)));
    const today = open.filter(t => t.due != null && kind(t) !== 'over' && new Date(deadline(t.due)).toDateString() === new Date().toDateString()).length;
    $('#b-info').textContent = !loadedAt ? (loading ? tr('common.loading') : '') : [b?.name, tr('board.summary', open.length, today), tr('list.updatedAt', new Date(loadedAt).toLocaleTimeString(I18n.locale()))].filter(Boolean).join(' · ');

    const box = $('#b-cols'), left = box.scrollLeft, cols = loadedAt ? columns() : [];
    box.replaceChildren(...cols.map(c => column(c, rows.filter(t => c.states.includes(t.state)))));
    box.scrollLeft = left;
  }

  // ---------- Tải dữ liệu ----------
  async function load() {
    const my = ++seq;
    loading = true;
    if (!loadedAt) paint();
    try {
      if (!myLogin) myLogin = (await api.getMe().catch(() => null))?.login || null; // vừa mở app: bộ lọc "Việc của tôi" cần biết mình là ai
      if (!boards) boards = await api.boards().catch(() => null); // không đọc được bảng: dùng cột mặc định, lần tải sau thử lại
      if (!allProjects) allProjects = await api.listProjects().catch(() => null);
      const list = await api.boardTasks(); // mọi dự án, không chỉ các dự án gắn với bảng Agile
      if (my !== seq) return; // đã có lần tải mới hơn
      if (!loadedAt) showError(''); // lần đầu bị mất mạng, nay tải được
      tasks = list;
      loadedAt = Date.now();
      loading = false;
      paint();
    } catch (e) {
      if (my !== seq) return;
      loading = false;
      showError(tr('common.error', clean(e)));
      paint();
    }
  }
  const refreshIfOld = () => { if (visible() && !loading && !document.hidden && !$('#detail').open && !tasks.some(t => t.saving) && Date.now() - loadedAt > RELOAD_MS) load(); };

  // ---------- Hộp tạo task: dùng lại nguyên form của tab "Tạo task" ----------
  const form = $('#new-form'), home = form.parentElement;
  $('#b-new').onclick = async () => {
    $('#ndlg').append(form);
    $('#ndlg').showModal();
    await loadProjects();
    const sel = $('#n-project'), o = view.proj && [...sel.options].find(x => x.dataset.short === view.proj);
    if (o && sel.value !== o.value && !typingTask()) { sel.value = o.value; sel.dispatchEvent(new Event('change')); }
  };
  $('#nd-close').onclick = () => $('#ndlg').close();
  $('#ndlg').addEventListener('close', () => home.append(form)); // đóng giữa chừng: nội dung đang gõ vẫn còn
  document.addEventListener('task:created', () => { if ($('#ndlg').open) { $('#ndlg').close(); $('#n-msg').textContent = ''; } if (visible()) load(); });

  $('#b-mine').onclick = () => { view.mine = !view.mine; view.who = ''; save(); paint(); };
  $('#b-over').onclick = () => { view.over = !view.over; paint(); };
  $('#b-proj').onchange = e => { view.proj = e.target.value; save(); paint(); };
  const syncRange = () => { $('#b-range').value = view.range; $('#b-custom').hidden = view.range !== 'custom'; $('#b-from').value = view.from; $('#b-to').value = view.to; };
  syncRange();
  $('#b-range').onchange = e => { view.range = e.target.value; syncRange(); save(); paint(); };
  $('#b-from').onchange = e => { view.from = e.target.value; save(); paint(); };
  $('#b-to').onchange = e => { view.to = e.target.value; save(); paint(); };
  $('#b-board').onchange = e => { view.board = e.target.value; loadedAt = 0; tasks = []; save(); load(); };
  $('#b-search').oninput = paint;
  $('header nav button[data-tab=board]').addEventListener('click', () => { showError(''); paint(); load(); });
  $('#refresh').addEventListener('click', () => { if (visible()) { boards = allProjects = null; load(); } });
  $('#detail').addEventListener('close', () => { if (visible()) load(); });
  api.onTasks(refreshIfOld);
  setInterval(refreshIfOld, 15e3);
})();
