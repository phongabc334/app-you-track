const { app } = require('electron');
const store = require('../../src/store');
const { YouTrack } = require('../../src/youtrack');
app.whenReady().then(async () => { try {
  const cfg = store.load(), c = new YouTrack({ baseUrl: cfg.baseUrl, token: store.getToken(cfg), dueField: 'Hạn', stateField: cfg.stateField, dueTime: '17:30' });
  const key = process.argv.find(a => /^AI-\d+$/.test(a)); const [t] = await c.queryTasks('issue id: ' + key);
  await c.command(t.id, 'for me'); await c.setDue(t.id, '2026-12-15'); console.log('đã giao cho tôi + hạn 15/12', key);
} catch (e) { console.log('LỖI', e.message); } app.quit(); });
