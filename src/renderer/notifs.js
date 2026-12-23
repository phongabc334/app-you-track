// Tab "Thông báo": xem lại mọi thông báo app đã phát (lưu ở main, xem src/history.js).
(() => {
  // nhóm lọc -> [biểu tượng, các tag thuộc nhóm (tag đặt trong notifier.js / main.js)]
  const GROUPS = {
    task: ['📌', ['assigned', 'bug']],
    state: ['🔄', ['statechange', 'watchstate', 'reopened', 'testing']],
    comment: ['💬', ['comment', 'watchcomment', 'mention']],
    due: ['⏰', ['due', 'due-last', 'duechange']],
    work: ['⚠️', ['no-task', 'last-task', 'incomplete', 'stale']],
    other: ['📋', []], // tóm tắt đầu/cuối ngày, kết nối…
  };
  const NAMES = {
    task: tr('notifs.groupTask'), state: tr('notifs.groupState'), comment: tr('notifs.groupComment'),
    due: tr('notifs.groupDue'), work: tr('notifs.groupWork'), other: tr('notifs.groupOther'),
  };
  const groupOf = tag => Object.keys(GROUPS).find(g => GROUPS[g][1].includes(tag)) || 'other';
  let list = [], unreadOnly = false;

  const startOfDay = ms => new Date(ms).setHours(0, 0, 0, 0);
  function dayLabel(ms) {
    const d = startOfDay(ms), y = new Date(); y.setDate(y.getDate() - 1);
    if (d === startOfDay(Date.now())) return tr('notifs.today');
    if (d === startOfDay(y)) return tr('notifs.yesterday');
    return new Date(ms).toLocaleDateString(I18n.locale(), { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  const markRead = n => { if (!n.read) api.notifsRead([n.id]); };

  function card(n) {
    const li = el('li', 'notif' + (n.read ? '' : ' unread'));
    const main = el('div', 'nt-main'), head = el('div', 'nt-head');
    const time = el('time', '', new Date(n.at).toLocaleTimeString(I18n.locale(), { hour: '2-digit', minute: '2-digit' }));
    time.title = new Date(n.at).toLocaleString(I18n.locale());
    head.append(el('b', '', n.title), time);
    main.append(head);
    // dòng "KEY: nội dung" của task đính kèm thành dòng bấm được; các dòng khác giữ nguyên chữ
    const left = new Map(n.items.map(it => [it.key, it]));
    const link = (it, text) => {
      const b = el('button', 'nt-task');
      b.type = 'button';
      b.title = tr('list.viewDetail');
      b.append(el('b', '', it.key), ' ' + text);
      b.onclick = e => { e.stopPropagation(); markRead(n); openDetail(it); };
      return b;
    };
    for (const line of n.body.split('\n')) {
      const key = line.split(':')[0], it = left.get(key);
      if (it) { left.delete(key); main.append(link(it, line.slice(key.length + 1).trim())); }
      else if (line.trim()) main.append(el('div', 'nt-line', line.trim()));
    }
    for (const it of left.values()) main.append(link(it, it.summary)); // task chỉ được nhắc trong câu, không có dòng riêng
    li.append(el('span', 'nt-icon', GROUPS[groupOf(n.tag)][0]), main);
    if (!n.read) {
      const b = el('button', 'nt-read', '✓');
      b.type = 'button';
      b.title = tr('notifs.markRead');
      b.onclick = () => markRead(n);
      li.append(b);
    }
    return li;
  }

  function paint() {
    const unread = list.filter(n => !n.read).length, badge = $('#nt-badge');
    badge.hidden = !unread;
    badge.textContent = unread > 99 ? '99+' : unread;
    $('#nt-c-all').textContent = list.length;
    $('#nt-c-unread').textContent = unread;
    $('#nt-readall').disabled = !unread;
    $('#nt-clear').disabled = !list.length;
    if ($('#tab-notifs').hidden) return;

    const g = $('#nt-group').value, q = $('#nt-search').value.trim().toLowerCase();
    const rows = list.filter(n => (!unreadOnly || !n.read) && (!g || groupOf(n.tag) === g) && (!q || (n.title + '\n' + n.body).toLowerCase().includes(q)));
    const out = [];
    let day = null, ul;
    for (const n of rows) {
      const d = startOfDay(n.at);
      if (d !== day) { day = d; ul = el('ul'); out.push(el('h3', 'nt-day', dayLabel(n.at)), ul); }
      ul.append(card(n));
    }
    $('#nt-list').replaceChildren(...out);
    $('#nt-empty').hidden = rows.length > 0;
    $('#nt-empty').textContent = list.length ? tr('notifs.noMatch') : tr('notifs.empty');
  }

  $('#nt-group').replaceChildren(new Option(tr('notifs.groupAll'), ''), ...Object.keys(GROUPS).map(g => new Option(GROUPS[g][0] + ' ' + NAMES[g], g)));
  $('#nt-group').onchange = paint;
  $('#nt-search').oninput = paint;
  $$('#nt-filters button[data-u]').forEach(b => b.onclick = () => {
    unreadOnly = b.dataset.u === '1';
    $$('#nt-filters button[data-u]').forEach(x => x.classList.toggle('active', x === b));
    paint();
  });
  $('#nt-readall').onclick = () => api.notifsRead();
  $('#nt-clear').onclick = () => confirm(tr('notifs.confirmClear')) && api.notifsClear();
  $('#nt-settings').onclick = () => { $('header nav button[data-tab=settings]').click(); showSec('notify'); };
  $('header nav button[data-tab=notifs]').addEventListener('click', paint);
  api.onNotifs(l => { list = l; paint(); });
  api.getNotifs().then(l => { list = l; paint(); }).catch(() => {});
})();
