const { app } = require('electron');
const store = require('../../src/store');
app.whenReady().then(async () => { try {
  const cfg = store.load(), tok = store.getToken(cfg), base = cfg.baseUrl.replace(/\/$/, '');
  const H = { Authorization: 'Bearer ' + tok, Accept: 'application/json', 'Content-Type': 'application/json' };
  const r = await fetch(base + '/api/users/me/drafts?fields=id', { method: 'POST', headers: H, body: JSON.stringify({ project: { id: process.argv.find(a => /^0-\d$/.test(a)) || '0-6' } }) });
  const d = await r.json(); const all = new Set();
  const set = async (name, type, value) => { const u = await fetch(base + '/api/issues/' + d.id + '?fields=customFields(name)', { method: 'POST', headers: H, body: JSON.stringify({ customFields: [{ name, $type: type, value: { name: value } }] }) }); const j = await u.json(); const n = (j.customFields || []).map(c => c.name); n.forEach(x => all.add(x)); console.log(name + '=' + value, u.status, n.length); };
  for (const t of ['Feature', 'Task', 'Bug', 'User Story']) await set('Loại việc', 'SingleEnumIssueCustomField', t);
  for (const s of ['In Progress', 'Testing', 'Reopened', 'Closed', 'Cancelled']) await set('Trạng thái', 'StateIssueCustomField', s);
  console.log('HỢP:', [...all].join(' | '));
  await fetch(base + '/api/issues/' + d.id, { method: 'DELETE', headers: H });
} catch (e) { console.log('LỖI', e.message); } app.quit(); });
