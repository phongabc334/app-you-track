const { tr } = I18n;
const root = document.getElementById('root');

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function btn(label, cls, fn) {
  const b = el('button', cls, label);
  b.onclick = fn;
  return b;
}

alertApi.onAlerts(({ alerts, snoozeMinutes, ui }) => {
  Theme.apply(ui);
  I18n.set(ui?.lang);
  document.documentElement.lang = I18n.lang();
  root.replaceChildren(...alerts.map(a => {
    const card = el('div', 'card');
    card.append(el('div', 'title', a.title), el('div', 'body', a.body));
    for (const it of a.items) {
      const row = el('div', 'item');
      const key = el('b', '', it.key);
      key.onclick = () => alertApi.act({ type: 'openItem', id: a.id, itemId: it.id });
      row.append(key, el('span', '', it.summary),
        btn(tr('alert.done'), 'small', () => confirm(tr('list.confirmComplete', it.key)) && alertApi.act({ type: 'doneItem', id: a.id, itemId: it.id })));
      card.append(row);
    }
    const btns = el('div', 'btns');
    if (a.snoozable) btns.append(btn(tr('alert.snooze', snoozeMinutes), 'primary', () => alertApi.act({ type: 'snooze', id: a.id })));
    btns.append(btn(tr('alert.openApp'), '', () => alertApi.act({ type: 'openApp', id: a.id })), btn(tr('alert.dismiss'), '', () => alertApi.act({ type: 'dismiss', id: a.id })));
    card.append(btns);
    return card;
  }));
  alertApi.resize(root.offsetHeight);
});
