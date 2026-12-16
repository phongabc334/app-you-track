// Đa ngôn ngữ. Chữ hiển thị nằm trong src/locales/vi.js và src/locales/en.js; nơi dùng chỉ gọi key.
// Dùng chung cho main process (require) và giao diện (thẻ <script>, nạp sau hai file locales).
//   JS:   tr('list.confirmState', a, b)   — {0}, {1} trong câu là tham số; {0s} thành "s" khi tham số khác 1 (số nhiều tiếng Anh)
//   HTML: data-i18n="key" (nội dung thẻ), data-i18n-title="key", data-i18n-placeholder="key"
// Thêm câu mới: thêm cùng một key vào cả hai file, rồi chạy: node scripts/e2e/unit-i18n.js
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory({ vi: require('./locales/vi'), en: require('./locales/en') });
  else root.I18n = factory(root.Locales);
})(typeof self !== 'undefined' ? self : this, function (dicts) {
  const DEFAULT = 'vi'; // khi người dùng chưa chọn ngôn ngữ
  let cur = DEFAULT;
  const set = lang => { cur = Object.hasOwn(dicts, lang) ? lang : DEFAULT; };
  const tr = (key, ...args) => {
    const text = dicts[cur][key] ?? dicts.vi[key] ?? key; // thiếu bản dịch thì dùng tiếng Việt, thiếu cả hai thì hiện key
    return args.length ? text.replace(/\{(\d)(s?)\}/g, (_, i, plural) => (plural ? (Number(args[i]) === 1 ? '' : 's') : String(args[i]))) : text;
  };

  // Nhãn hiển thị của field YouTrack (tên gốc là tiếng Việt, vd "Hạn"); field lạ thì giữ nguyên tên
  const fieldKeys = new Map(Object.entries(dicts.vi).filter(([k]) => k.startsWith('field.')).map(([k, name]) => [name.toLowerCase(), k]));
  const field = name => { const k = cur !== 'vi' && fieldKeys.get(String(name).toLowerCase()); return k ? tr(k) : name; };

  function apply(root) {
    for (const e of root.querySelectorAll('[data-i18n]')) e.textContent = tr(e.dataset.i18n);
    for (const a of ['title', 'placeholder']) for (const e of root.querySelectorAll('[data-i18n-' + a + ']')) e.setAttribute(a, tr(e.getAttribute('data-i18n-' + a)));
  }

  return { dicts, set, tr, field, apply, lang: () => cur, locale: () => (cur === 'en' ? 'en-GB' : 'vi-VN') };
});
