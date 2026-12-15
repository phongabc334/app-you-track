const { app } = require('electron');
const store = require('../../src/store');
const { YouTrack } = require('../../src/youtrack');
app.whenReady().then(async () => {
  const cfg = store.load(), c = new YouTrack({ baseUrl: cfg.baseUrl, token: store.getToken(cfg) });
  const l = (await c.queryTasks('project: AI')).filter(t => t.summary.startsWith('[TEST app]'));
  for (const t of l) { const a = await c.req(`/issues/${t.id}/attachments`, { query: { fields: 'name,size,mimeType' } }); console.log(t.key, t.summary, '→', JSON.stringify(a)); }
  app.quit();
});
