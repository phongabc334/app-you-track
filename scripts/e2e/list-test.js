const { app } = require('electron');
const store = require('../../src/store');
const { YouTrack } = require('../../src/youtrack');
app.whenReady().then(async () => {
  const cfg = store.load(), c = new YouTrack({ baseUrl: cfg.baseUrl, token: store.getToken(cfg), dueField: cfg.dueField });
  const all = await c.queryTasks('project: AI');
  for (const t of all.filter(t => t.summary.startsWith('[TEST app]'))) console.log(t.key, '|', t.summary, '| type=' + t.type, 'est=' + t.estMin, 'due=' + (t.due && new Date(t.due).toString().slice(4, 21)), 'children=' + t.hasChildren, 'resolved=' + !!t.resolved);
  app.quit();
});
