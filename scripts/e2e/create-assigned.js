// GHI THẬT: tạo 1 bug [TEST app] giao cho chính mình (giả lập tester giao việc). Xóa bằng delete-test.js.
const { app } = require('electron');
const store = require('../../src/store');
const { YouTrack } = require('../../src/youtrack');
app.whenReady().then(async () => { try {
  const cfg = store.load(), c = new YouTrack({ baseUrl: cfg.baseUrl, token: store.getToken(cfg), dueField: 'Hạn', stateField: cfg.stateField, dueTime: '17:30' });
  console.log('a'); const me = await c.me(); console.log('me'); const AI = (await c.projects()).find(p => p.shortName === 'AI'); console.log('proj'); const pf = await c.projectFields(AI.id); console.log('pf'); const b = n => pf.find(f => f.name === n);
  const first = n => b(n).options[0].value;
  const due = new Date(); due.setDate(due.getDate() + 1); due.setHours(10, 0, 0, 0);
  console.log(pf.map(f => f.name).join(','));
  const mk = (n, v) => b(n) && { name: n, ft: b(n).ft, value: v };
  const fields = [mk('Assignee', me.login), mk('Loại việc', 'Task'), mk('Estimation', '1h'), mk('Hạn', due.getTime())].filter(Boolean);
  const r = await c.createTask({ projectId: AI.id, summary: '[TEST app] bug giao cho tôi', description: 'test thông báo', fields, assignMe: false });
  console.log('đã tạo', r.idReadable);
} catch (e) { console.log('LỖI', e.message); } app.quit();
});
