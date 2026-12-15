// CHỈ ĐỌC: xem danh sách draft của tôi (web dùng cái này để điền sẵn form tạo issue).
const { app } = require('electron');
const store = require('../../src/store');
app.whenReady().then(async () => { try {
  const cfg = store.load(), tok = store.getToken(cfg), base = cfg.baseUrl.replace(/\/$/, '');
  const r = await fetch(base + '/api/users/me/drafts?fields=id,idReadable,summary,description,project(id,shortName),customFields(name,value(name,login,presentation)),created,updated&$top=20', { headers: { Authorization: 'Bearer ' + tok, Accept: 'application/json' } });
  console.log(r.status, (await r.text()).slice(0, 3000));
  const p = await (await fetch(base + '/api/admin/projects?fields=id,shortName,description&$top=50', { headers: { Authorization: 'Bearer ' + tok, Accept: 'application/json' } })).text();
  console.log('projects', p.slice(0, 800));
} catch (e) { console.log('LỖI', e.message); } app.quit(); });
