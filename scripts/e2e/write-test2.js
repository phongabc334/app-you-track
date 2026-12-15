// Chạy lại các bước đổi trạng thái/hoàn thành trên task [TEST app] đã tạo (AI-19).
const { app } = require('electron');
const store = require('../../src/store');
const { YouTrack } = require('../../src/youtrack');
const step = async (n, fn) => { try { console.log('✅', n, await fn() ?? ''); } catch (e) { console.log('❌', n, '→', e.message); } };
app.whenReady().then(async () => {
  const cfg = store.load();
  const c = new YouTrack({ baseUrl: cfg.baseUrl, token: store.getToken(cfg), dueField: 'Hạn', dueTime: cfg.workEnd });
  const t = (await c.queryTasks('issue id: AI-19'))[0], id = t.id;
  console.log('trước:', t.key, t.state);
  const cur = async () => (await c.queryTasks('issue id: AI-19'))[0];
  for (const s of ['In Progress', 'Testing', 'On Hold', 'In Progress']) await step('Đổi trạng thái → ' + s, async () => { await c.setState(id, s); const x = await cur(); if (x.state !== s) throw new Error('state=' + x.state); return x.state; });
  await step('Case lỗi: trạng thái không tồn tại', async () => { try { await c.setState(id, 'Khong ton tai'); } catch (e) { return 'đã báo lỗi: ' + e.message.slice(0, 150); } throw new Error('đáng ra phải lỗi'); });
  await step('Case lỗi: ghi giờ (quyền)', async () => { try { await c.addWorkItem(id, { minutes: 5, text: 'x' }); return 'ghi được'; } catch (e) { return 'báo: ' + e.message.slice(0, 200); } });
  await step('Hoàn thành (tự chọn trạng thái)', async () => { await c.complete(id, ''); const x = await cur(); return `state=${x.state}, resolved=${!!x.resolved}`; });
  await step('Không còn trong danh sách mở', async () => { if ((await c.myTasks()).some(x => x.key === 'AI-19')) throw new Error('vẫn còn'); return 'ok'; });
  await step('Mở lại task (Reopened) rồi đóng bằng Cancelled', async () => { await c.setState(id, 'Reopened'); const a = (await cur()).state; await c.complete(id, 'Cancelled'); const x = await cur(); return `${a} → ${x.state}, resolved=${!!x.resolved}`; });
  app.quit();
});
