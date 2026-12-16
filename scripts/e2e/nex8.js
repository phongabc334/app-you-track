const { app } = require('electron');
const store = require('../../src/store');
app.whenReady().then(async () => { try {
  const cfg = store.load(), tok = store.getToken(cfg), base = cfg.baseUrl.replace(/\/$/, '');
  const H = { Authorization: 'Bearer ' + tok, Accept: 'application/json' };
  const r = await fetch(base + '/api/issues/NEX-8?fields=id,description,attachments(id,name,url,mimeType,size,thumbnailURL),comments(id,text,attachments(id,name,url,mimeType))', { headers: H });
  console.log(r.status, (await r.text()).slice(0, 2500));
} catch (e) { console.log('LỖI', e.message); } app.quit(); });
