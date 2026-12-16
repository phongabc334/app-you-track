// Lịch sử thông báo cho tab "Thông báo". Thuần JS, không phụ thuộc Electron để dễ kiểm thử.
// Mỗi mục: { id, at, tag, title, body, items: [{ id, key, summary }], read }. Mới nhất đứng đầu.
const KEEP_MS = 30 * 864e5, MAX = 500;

function createHistory({ list = [], save = () => {}, onChange = () => {}, now = Date.now } = {}) {
  let all = Array.isArray(list) ? list.filter(n => n && n.id && n.at) : [], seq = 0;
  const trim = () => { all = all.filter(n => now() - n.at < KEEP_MS).slice(0, MAX); };
  const commit = () => { trim(); save(all); onChange(all); };
  trim();
  return {
    list: () => { trim(); return all; },
    /** Ghi một thông báo, trả về id để đánh dấu đã đọc khi người dùng xử lý trên popup. */
    add(a) {
      // "chưa có việc" được nhắc đi nhắc lại: chỉ giữ lần nhắc mới nhất chưa đọc, kẻo lấp hết tin khác
      if (a.tag === 'no-task') all = all.filter(n => n.tag !== 'no-task' || n.read);
      const n = {
        id: now() + '-' + ++seq, at: a.at || now(), tag: a.tag, title: a.title, body: a.body || '', read: false,
        items: (a.items || []).map(({ id, key, summary }) => ({ id, key, summary })),
      };
      all.unshift(n);
      commit();
      return n.id;
    },
    /** Đánh dấu đã đọc; không truyền ids = tất cả. */
    read(ids) {
      const hit = all.filter(n => !n.read && (!ids || ids.includes(n.id)));
      if (!hit.length) return;
      hit.forEach(n => { n.read = true; });
      commit();
    },
    clear() { all = []; commit(); },
  };
}

module.exports = { createHistory, KEEP_MS, MAX };
