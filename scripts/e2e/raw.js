// Đọc thô (chỉ GET) để xem cấu trúc field thật của YouTrack. Chạy bằng: electron scripts/e2e/raw.js --user-data-dir=...
const { app } = require('electron');
const store = require('../../src/store');
app.whenReady().then(async () => {
  const cfg = store.load(), token = store.getToken(cfg), base = cfg.baseUrl.replace(/\/+$/, '');
  const get = async p => { const r = await fetch(base + '/api' + p, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } }); return r.ok ? r.json() : `HTTP ${r.status} ${(await r.text()).slice(0, 200)}`; };
  const f = 'idReadable,resolved,project(shortName),customFields($type,name,value($type,name,login,presentation))';
  for (const q of ['for: me', '#Unresolved']) {
    const r = await get('/issues?$top=4&fields=' + encodeURIComponent(f) + '&query=' + encodeURIComponent(q));
    console.log('QUERY', q);
    for (const i of Array.isArray(r) ? r : [r]) console.log(' ', i.idReadable ?? i, 'resolved=' + i.resolved, (i.customFields || []).map(c => `${c.name}[${c.$type.replace('IssueCustomField', '')}]=${typeof c.value === 'object' && c.value ? (c.value.name || c.value.login || c.value.presentation) : c.value}`).join(' ; '));
  }
  console.log('ME', JSON.stringify(await get('/users/me?fields=login')));
  app.quit();
});
