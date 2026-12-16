// Kiểm tra lịch sử thông báo (không cần mạng): node scripts/e2e/unit-history.js
const assert = require('assert');
const { createHistory, KEEP_MS, MAX } = require('../../src/history');
let t = 1e12, saved, changes = 0;
const h = createHistory({ now: () => t, save: l => { saved = JSON.parse(JSON.stringify(l)); }, onChange: () => changes++ });
const a = h.add({ tag: 'bug', title: 'A', body: 'W-1: x', items: [{ id: '1', key: 'W-1', summary: 'x', url: 'u' }] });
t += 1000;
const b = h.add({ tag: 'comment', title: 'B', body: '' });
assert.deepStrictEqual(h.list().map(n => n.id), [b, a]); // mới nhất đứng đầu
assert.deepStrictEqual(saved[1].items, [{ id: '1', key: 'W-1', summary: 'x' }]);
h.read([a]);
assert.deepStrictEqual(h.list().map(n => n.read), [false, true]);
const c = changes; h.read([a]); h.read(['lạ']); assert.strictEqual(changes, c); // không đổi gì thì không ghi lại
h.read(); assert(h.list().every(n => n.read));
h.add({ tag: 'no-task', title: 'n1' }); h.add({ tag: 'no-task', title: 'n2' }); // nhắc lặp lại chỉ giữ bản mới nhất chưa đọc
assert.deepStrictEqual(h.list().filter(n => n.tag === 'no-task').map(n => n.title), ['n2']);
h.add({ tag: 'due', title: 'd1' }); h.add({ tag: 'due', title: 'd2' }); // loại khác giữ đủ
assert.strictEqual(h.list().filter(n => n.tag === 'due').length, 2);
assert.strictEqual(createHistory({ now: () => t, list: saved }).list().length, 5); // mở lại app vẫn còn
assert.strictEqual(createHistory({ now: () => t, list: { hỏng: 1 } }).list().length, 0); // file hỏng thì bắt đầu lại
t += KEEP_MS; assert.strictEqual(h.list().length, 0); // quá 30 ngày thì bỏ
for (let i = 0; i < MAX + 5; i++) h.add({ tag: 'bug', title: String(i) });
assert.strictEqual(h.list().length, MAX); assert.strictEqual(h.list()[0].title, String(MAX + 4));
h.clear(); assert.deepStrictEqual(saved, []);
console.log('✅ lịch sử thông báo đạt');
