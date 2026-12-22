// Kiểm thử bộ hẹn giờ đổi trạng thái: node scripts/e2e/unit-scheduler.js
const assert = require('assert');
const { createScheduler, LATE_OK_MS } = require('../../src/scheduler');
(async () => {
  let t = 1e12; const now = () => t, calls = [], fin = [], saved = [];
  let fail = false;
  const mk = (list = []) => createScheduler({ list, now, save: l => saved.push(l.length), onFinish: s => fin.push(s.status),
    run: async s => { calls.push(s.key + '→' + s.state); if (fail) throw new Error('403 Forbidden'); return s.key === 'A-2' ? { note: 'already' } : {}; } });
  const s = mk();
  const task = (n) => ({ id: '1-' + n, key: 'A-' + n, summary: 's' + n, project: 'A' });
  assert.throws(() => s.add({ task: task(1), at: t - 1, state: 'Testing' }), /past/, 'không hẹn vào quá khứ');
  const i1 = s.add({ task: task(1), at: t + 60e3, state: 'Testing' });
  s.add({ task: task(2), at: t + 30e3, state: 'Closed' });
  assert.throws(() => s.add({ task: task(1), at: t + 60e3, state: 'Testing' }), /duplicate/, 'không trùng');
  assert.deepStrictEqual(s.list().map(x => x.key), ['A-2', 'A-1'], 'xếp theo giờ');
  assert.deepStrictEqual(await s.tick(), [], 'chưa đến giờ thì không chạy');
  t += 31e3;
  let r = await s.tick(); assert.strictEqual(r.length, 1); assert.deepStrictEqual(calls, ['A-2→Closed']); assert.strictEqual(r[0].note, 'already');
  t += 40e3; r = await s.tick(); assert.deepStrictEqual(calls, ['A-2→Closed', 'A-1→Testing']); assert.strictEqual(s.list().filter(x => x.status === 'done').length, 2);
  assert.deepStrictEqual(fin, ['done', 'done']);
  // huỷ hẹn giờ
  const i3 = s.add({ task: task(3), at: t + 10e3, state: 'On Hold' }); s.remove(i3.id); t += 20e3;
  assert.deepStrictEqual(await s.tick(), [], 'đã huỷ thì không chạy');
  // lỗi
  fail = true; s.add({ task: task(4), at: t + 1e3, state: 'Closed' }); t += 2e3; r = await s.tick();
  assert.strictEqual(r[0].status, 'failed'); assert.match(r[0].error, /403/);
  // app tắt lâu: nạp lại danh sách quá hạn quá 24h → bỏ lỡ; trong 24h → vẫn chạy (trễ)
  fail = false; calls.length = 0;
  const old = [{ id: 'x1', taskId: '1-9', key: 'A-9', summary: '', project: 'A', state: 'Closed', at: t - LATE_OK_MS - 1, created: 0, status: 'pending' },
    { id: 'x2', taskId: '1-8', key: 'A-8', summary: '', project: 'A', state: 'Closed', at: t - 3600e3, created: 0, status: 'running' }];
  const s2 = mk(old); r = await s2.tick();
  assert.deepStrictEqual(r.map(x => x.status).sort(), ['done', 'missed']); assert.deepStrictEqual(calls, ['A-8→Closed']); assert(r.find(x => x.key === 'A-8').late, 'đánh dấu chạy trễ');
  // dọn mục cũ sau 7 ngày
  t += 8 * 864e5; assert.strictEqual(s2.list().length, 0); s2.add({ task: task(5), at: t + 1e3, state: 'Closed' }); s2.clearFinished(); assert.strictEqual(s2.list().length, 1, 'xoá mục đã xong không đụng mục chờ');
  // sửa hẹn giờ
  const s3 = mk(); const e1 = s3.add({ task: task(6), at: t + 10e3, state: 'Closed' });
  assert.throws(() => s3.update(e1.id, { task: task(6), at: t - 1, state: 'Closed' }), /past/);
  s3.update(e1.id, { task: task(7), at: t + 60e3, state: 'Testing' }); assert.strictEqual(s3.list().length, 1);
  t += 20e3; assert.deepStrictEqual(await s3.tick(), [], 'đã dời giờ thì chưa chạy');
  t += 41e3; fail = true; await s3.tick(); fail = false;
  s3.update(e1.id, { task: task(7), at: t + 1e3, state: 'Testing' }); assert.strictEqual(s3.list()[0].status, 'pending'); assert.strictEqual(s3.list()[0].error, undefined, 'mục lỗi sửa xong chờ chạy lại');
  t += 2e3; await s3.tick(); assert.throws(() => s3.update(e1.id, { task: task(7), at: t + 1e3, state: 'Closed' }), /locked/, 'đã đổi rồi thì không sửa');
  console.log('✅ hẹn giờ đạt');
})().catch(e => { console.error(e); process.exit(1); });
