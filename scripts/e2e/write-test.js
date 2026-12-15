// Kiểm thử GHI trên YouTrack thật (chỉ tạo 1 task "[TEST app]" rồi thao tác trên chính task đó).
const { app } = require('electron');
const store = require('../../src/store');
const { YouTrack, deadlineOf } = require('../../src/youtrack');
const ok = (n, d = '') => console.log('✅', n, d), bad = (n, e) => console.log('❌', n, '→', e.message || e);
const step = async (n, fn) => { try { const r = await fn(); ok(n, r === undefined ? '' : String(r)); return r; } catch (e) { bad(n, e); } };

app.whenReady().then(async () => {
  const cfg = store.load();
  const c = new YouTrack({ baseUrl: cfg.baseUrl, token: store.getToken(cfg), dueField: 'Hạn', stateField: cfg.stateField, dueTime: cfg.workEnd });
  const me = await c.me();
  const AI = (await c.projects()).find(p => p.shortName === 'AI');
  const pf = await c.projectFields(AI.id);
  const byName = n => pf.find(f => f.name === n);
  const tomorrow = new Date(Date.now() + 864e5); tomorrow.setHours(17, 0, 0, 0);

  // 1. Tạo task với nhiều loại field như form
  const fields = [
    { name: 'Priority', ft: byName('Priority').ft, value: 'Normal' },
    { name: 'Assignee', ft: byName('Assignee').ft, value: me.login },
    { name: 'Trạng thái', ft: byName('Trạng thái').ft, value: 'New' },
    { name: 'Loại việc', ft: byName('Loại việc').ft, value: 'Task' },
    { name: 'Thị trường', ft: byName('Thị trường').ft, value: [byName('Thị trường').options[0].value, byName('Thị trường').options[1].value] },
    { name: 'Estimation', ft: byName('Estimation').ft, value: '1h 30m' },
    { name: 'Hạn', ft: byName('Hạn').ft, value: tomorrow.getTime() },
    { name: 'Số lần mở lại', ft: byName('Số lần mở lại').ft, value: 1 },
  ];
  const issue = await step('Tạo task (8 field: enum, user, state, multi-enum, period, datetime, integer)', async () =>
    (await c.createTask({ projectId: AI.id, summary: '[TEST app] Kiểm thử YouTrack Desktop - có thể xóa', description: 'Task tạo tự động để test app. Có thể xóa.', fields, assignMe: false })).idReadable);
  if (!issue) return app.quit();
  const found = async () => (await c.queryTasks('issue id: ' + issue))[0];
  const t = await found();
  const id = t.id;
  console.log('   đọc lại:', JSON.stringify({ key: t.key, state: t.state, priority: t.priority, due: t.due && new Date(t.due).toString().slice(4, 21), dueOk: Math.abs(t.due - tomorrow.getTime()) < 6e4 }));
  await step('Task xuất hiện trong "for: me #Unresolved"', async () => { const l = await c.myTasks(); if (!l.some(x => x.key === issue)) throw new Error('không thấy'); return l.length + ' task mở'; });
  await step('Chi tiết task (detail) đọc được field', async () => { const d = await c.detail(id); return d.customFields.map(f => f.name + '=' + (f.value?.name ?? f.value?.fullName ?? f.value?.presentation ?? JSON.stringify(f.value))).slice(0, 12).join(' | '); });

  // 2. Đặt / đổi / xóa hạn
  await step('Đổi hạn sang 2026-12-20', async () => { await c.setDue(id, '2026-12-20'); const x = await found(); return new Date(x.due).toString().slice(4, 21); });
  await step('Xóa hạn', async () => { await c.setDue(id, null); const x = await found(); if (x.due != null) throw new Error('hạn vẫn còn: ' + x.due); return 'due=null'; });
  await step('Đặt hạn lại', async () => { await c.setDue(id, '2026-12-25'); return new Date((await found()).due).toString().slice(4, 21); });
  const wrong = new YouTrack({ baseUrl: cfg.baseUrl, token: store.getToken(cfg), dueField: 'Due Date' });
  await step('Case lỗi: sai tên field hạn → báo lỗi rõ ràng', async () => { try { await wrong.setDue(id, '2026-12-25'); } catch (e) { return 'đã báo: ' + e.message; } throw new Error('đáng ra phải lỗi'); });

  // 3. Đổi trạng thái
  for (const s of ['In Progress', 'Testing', 'On Hold']) await step(`Đổi trạng thái → ${s}`, async () => { await c.setState(id, s); const x = await found(); if (x.state !== s) throw new Error('state hiện tại: ' + x.state); return x.state; });
  await step('Case lỗi: trạng thái không tồn tại', async () => { try { await c.setState(id, 'Khong ton tai'); } catch (e) { return 'đã báo: ' + e.message.slice(0, 120); } throw new Error('đáng ra phải lỗi'); });

  // 4. Comment, ghi giờ
  await step('Thêm comment', async () => { await c.addComment(id, 'Comment test từ app'); const d = await c.detail(id); return d.comments.length + ' comment'; });
  await step('Ghi giờ 5 phút', async () => { await c.addWorkItem(id, { minutes: 5, text: 'Test ghi giờ từ app' }); return 'ok'; });
  await step('Tổng giờ đã log hôm nay', async () => { const d = new Date(); return (await c.workMinutes(me.login, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)) + ' phút'; });

  // 5. Hoàn thành (tự chọn state đã giải quyết)
  await step('Hoàn thành (tự chọn trạng thái)', async () => { await c.complete(id, ''); const x = (await c.queryTasks('issue id: ' + issue))[0]; return `state=${x.state}, resolved=${!!x.resolved}`; });
  await step('Task đã đóng không còn trong danh sách mở', async () => { const l = await c.myTasks(); if (l.some(x => x.key === issue)) throw new Error('vẫn còn'); return 'ok'; });
  await step('Danh sách states + cờ resolved', async () => JSON.stringify(await c.stateValues()));
  console.log('Task test:', c.baseUrl + '/issue/' + issue);
  app.quit();
});
