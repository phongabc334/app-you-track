// Menu chọn tự vẽ thay cho popup gốc của hệ điều hành (trên macOS popup gốc đè lên ô và không style được).
// Thẻ <select> vẫn giữ giá trị và vẫn phát sự kiện change, nên phần code khác dùng như bình thường.
(() => {
  const GAP = 4, MARGIN = 8, MAX_H = 300, FILTER_FROM = 10; // từ 10 mục trở lên thì có ô tìm
  let cur = null; // { sel, pop, list, filter, items, at }
  const plain = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd'); // tìm không cần dấu
  const isSingle = t => t instanceof HTMLSelectElement && !t.multiple && t.size <= 1 && !t.disabled;
  const make = (cls, text) => { const e = document.createElement('div'); e.className = cls; if (text) e.textContent = text; return e; };

  function close(focus) {
    if (!cur) return;
    const { sel, pop } = cur;
    cur = null;
    pop.remove();
    sel.classList.remove('open');
    if (focus) sel.focus({ preventScroll: true });
  }

  function mark(i) {
    cur.items[cur.at]?.el.classList.remove('on');
    cur.at = i;
    const el = cur.items[i]?.el;
    if (el) { el.classList.add('on'); el.scrollIntoView({ block: 'nearest' }); }
  }
  function move(step) {
    const n = cur.items.length;
    for (let k = 1, i = cur.at; k <= n; k++) {
      i = i < 0 && step < 0 ? n - 1 : (i + step + n) % n;
      if (!cur.items[i].el.hidden && !cur.items[i].opt.disabled) return mark(i);
    }
  }
  function pick(i) {
    const { sel, items } = cur, opt = items[i]?.opt;
    if (!opt || opt.disabled || items[i].el.hidden) return;
    const changed = !opt.selected;
    if (changed) opt.selected = true;
    close(true);
    if (changed) for (const t of ['input', 'change']) sel.dispatchEvent(new Event(t, { bubbles: true }));
  }

  function place() {
    const { sel, pop, list } = cur, r = sel.getBoundingClientRect();
    const below = innerHeight - r.bottom - GAP - MARGIN, above = r.top - GAP - MARGIN;
    pop.style.minWidth = r.width + 'px';
    pop.style.maxWidth = Math.max(r.width, Math.min(360, innerWidth - 2 * MARGIN)) + 'px';
    const keep = list.scrollTop;
    list.style.maxHeight = '';
    const extra = pop.offsetHeight - list.offsetHeight, want = Math.min(MAX_H, pop.offsetHeight);
    const up = below < want && above > below;
    list.style.maxHeight = Math.max(60, Math.min(MAX_H, up ? above : below) - extra) + 'px';
    list.scrollTop = keep;
    pop.style.left = Math.max(MARGIN, Math.min(r.left, innerWidth - pop.offsetWidth - MARGIN)) + 'px';
    pop.style.top = (up ? r.top - GAP - pop.offsetHeight : r.bottom + GAP) + 'px';
  }

  function applyFilter() {
    const q = plain(cur.filter.value.trim());
    cur.items.forEach(x => { x.el.hidden = !plain(x.opt.text).includes(q); });
    cur.list.querySelectorAll('.sel-group').forEach(g => { // ẩn tên nhóm khi nhóm không còn mục nào
      let n = g.nextElementSibling, any = false;
      while (n && n.classList.contains('sel-opt')) { any ||= !n.hidden; n = n.nextElementSibling; }
      g.hidden = !any;
    });
    mark(-1);
    move(1);
    place();
  }

  function open(sel) {
    close();
    sel.focus({ preventScroll: true });
    const pop = make('sel-pop'), list = make('sel-list'), items = [];
    let group = null;
    for (const opt of sel.options) {
      const g = opt.parentElement instanceof HTMLOptGroupElement ? opt.parentElement : null;
      if (g && g !== group) list.append(make('sel-group', g.label));
      group = g;
      const i = items.length, el = make('sel-opt' + (opt.selected ? ' cur' : '') + (opt.disabled ? ' off' : ''), opt.text);
      el.title = opt.text;
      if (opt.dataset.tone) { el.dataset.tone = opt.dataset.tone; el.prepend(make('sel-dot')); }
      el.onmousemove = () => { if (cur?.at !== i && !opt.disabled) mark(i); };
      el.onclick = () => pick(i);
      items.push({ opt, el });
      list.append(el);
    }
    let filter = null;
    if (items.length >= FILTER_FROM) {
      filter = document.createElement('input');
      filter.className = 'sel-filter';
      filter.placeholder = I18n.tr('common.search');
      filter.oninput = applyFilter;
      pop.append(filter);
    }
    pop.append(list);
    (sel.closest('dialog') || document.body).append(pop); // trong dialog thì phải nằm trong dialog mới bấm được
    sel.classList.add('open');
    cur = { sel, pop, list, filter, items, at: -1 };
    place();
    mark(sel.selectedIndex);
    filter?.focus({ preventScroll: true });
  }

  document.addEventListener('mousedown', e => {
    if (cur?.pop.contains(e.target)) { if (e.target !== cur.filter) e.preventDefault(); return; }
    const was = cur?.sel;
    close();
    if (e.button === 0 && isSingle(e.target)) {
      e.preventDefault(); // chặn popup gốc
      if (was !== e.target) open(e.target);
    }
  }, true);

  document.addEventListener('keydown', e => {
    if (!cur) {
      if (isSingle(e.target) && !e.ctrlKey && !e.metaKey && ['ArrowDown', 'ArrowUp', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); open(e.target); }
      return;
    }
    if (e.isComposing) return; // đang gõ dấu tiếng Việt
    if (e.key === 'Tab') return close(true);
    const act = { ArrowDown: () => move(1), ArrowUp: () => move(-1), Enter: () => pick(cur.at), Escape: () => close(true) }[e.key]
      || (e.key === ' ' && !cur.filter ? () => pick(cur.at) : null);
    if (act) { e.preventDefault(); e.stopPropagation(); act(); return; }
    if (!cur.filter && e.key.length === 1 && !e.ctrlKey && !e.metaKey) { // gõ chữ cái để nhảy tới mục
      const n = cur.items.length, from = cur.at;
      for (let k = 1; k <= n; k++) {
        const i = (from + k + n) % n;
        if (!cur.items[i].opt.disabled && plain(cur.items[i].opt.text).startsWith(plain(e.key))) { mark(i); break; }
      }
      e.preventDefault();
    }
  }, true);

  document.addEventListener('scroll', e => { // cuộn trang: menu bám theo ô, ô ra khỏi màn hình thì đóng
    if (!cur || cur.pop.contains(e.target)) return;
    const r = cur.sel.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) close(); else place();
  }, true);
  addEventListener('resize', () => close());
  addEventListener('blur', () => close());
})();
