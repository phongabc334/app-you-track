const { app } = require('electron');
const store = require('../../src/store');
const { YouTrack } = require('../../src/youtrack');
app.whenReady().then(async () => {
  const cfg = store.load(), c = new YouTrack({ baseUrl: cfg.baseUrl, token: store.getToken(cfg), dueField: 'Hạn', stateField: cfg.stateField, dueTime: '17:30' });
  const key = process.argv.find(a => /^AI-\d+$/.test(a));
  const [t] = await c.queryTasks('issue id: ' + key);
  await c.setDue(t.id, '2026-12-16'); console.log('đã đổi hạn', key, new Date().toISOString());
  app.quit();
});
