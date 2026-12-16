// Kiểm tra ngôn ngữ (không cần mạng): node scripts/e2e/unit-i18n.js
// vi.js và en.js phải cùng bộ key, tham số khớp nhau, và mọi key được gọi trong code/HTML phải tồn tại.
const fs = require('fs'), path = require('path'), assert = require('assert');
const I = require('../../src/i18n');
const { vi, en } = I.dicts, src = path.join(__dirname, '../../src'), errs = [];
const VI = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
const read = f => fs.readFileSync(path.join(src, f), 'utf8');

for (const k of Object.keys(vi)) if (!Object.hasOwn(en, k)) errs.push('en.js thiếu key: ' + k);
for (const k of Object.keys(en)) if (!Object.hasOwn(vi, k)) errs.push('vi.js thiếu key: ' + k);
const ids = s => [...new Set([...String(s).matchAll(/\{(\d)\}/g)].map(m => m[1]))].sort().join();
for (const k of Object.keys(vi)) if (k in en && ids(vi[k]) !== ids(en[k])) errs.push('lệch tham số {n}: ' + k);
for (const l of ['vi', 'en']) { // key viết trùng trong một file thì bản sau âm thầm đè bản trước
  const seen = new Set();
  for (const m of read(`locales/${l}.js`).matchAll(/^ {2}'([\w.]+)':/gm)) seen.has(m[1]) ? errs.push(`${l}.js trùng key: ${m[1]}`) : seen.add(m[1]);
}

const used = new Set();
const files = ['main.js', 'notifier.js', 'youtrack.js', ...fs.readdirSync(path.join(src, 'renderer')).filter(f => /\.(js|html)$/.test(f)).map(f => 'renderer/' + f)];
for (const f of files) {
  const s = read(f);
  for (const m of s.matchAll(/\btr\((?:[\w.]+ \? )?'((?:\\.|[^'\\])*)'(?: : '((?:\\.|[^'\\])*)')?|data-i18n(?:-\w+)?="([^"]+)"|'(font\.\w+)'/g)) {
    for (const k of m.slice(1)) if (k) { used.add(k); if (!Object.hasOwn(vi, k)) errs.push(f + ' gọi key không tồn tại: ' + k); }
  }
}
// chữ tiếng Việt viết thẳng trong HTML (trừ tên ngôn ngữ)
for (const m of read('renderer/index.html').replace(/<!--[\s\S]*?-->/g, '').matchAll(/>([^<>]+)<|(?:title|placeholder)="([^"]+)"/g)) {
  const t = (m[1] || m[2]).trim();
  if (VI.test(t) && t !== 'Tiếng Việt') errs.push('index.html còn chữ viết thẳng: ' + t);
}
for (const k of Object.keys(vi)) if (!used.has(k) && !k.startsWith('field.')) errs.push('key không dùng ở đâu: ' + k);
errs.forEach(e => console.log('  ✗ ' + e));
assert(!errs.length, errs.length + ' lỗi');

assert.strictEqual(I.lang(), 'en'); // mặc định khi chưa chọn
I.set(undefined);
assert.strictEqual(I.lang(), 'en');
I.set('vi');
assert.strictEqual(I.tr('time.minutesAgo', 1), '1 phút trước');
assert.strictEqual(I.field('Hạn'), 'Hạn');
I.set('en');
assert.strictEqual(I.tr('time.minutesAgo', 1), '1 minute ago');
assert.strictEqual(I.tr('time.minutesAgo', 5), '5 minutes ago');
assert.strictEqual(I.field('Hạn'), 'Due date');
assert.strictEqual(I.field('Field lạ'), 'Field lạ');
assert.strictEqual(I.tr('list.confirmState', '{1} $&', 'B'), 'Change {1} $& to B?'); // nội dung người dùng không bị thay lần nữa
console.log('✅ ' + Object.keys(vi).length + ' key, vi.js và en.js khớp nhau');
