// Tạo draft tạm cho từng dự án để xem mô tả mẫu, rồi XÓA đúng draft vừa tạo (không đụng draft có sẵn của web).
const { app } = require('electron');
const store = require('../../src/store');
app.whenReady().then(async () => { try {
  const cfg = store.load(), tok = store.getToken(cfg), base = cfg.baseUrl.replace(/\/$/, '');
  const H = { Authorization: 'Bearer ' + tok, Accept: 'application/json', 'Content-Type': 'application/json' };
  for (const [name, id] of [['AI', '0-6'], ['BET', '0-4'], ['GAME', '0-1'], ['NEX', '0-7']]) {
    const r = await fetch(base + '/api/users/me/drafts?fields=id,description,summary,customFields(name,value(name,login))', { method: 'POST', headers: H, body: JSON.stringify({ project: { id } }) });
    const d = await r.json();
    console.log(name, r.status, JSON.stringify(d.description), 'fields có giá trị:', (d.customFields || []).filter(f => f.value && (!Array.isArray(f.value) || f.value.length)).map(f => f.name + '=' + (f.value.name || f.value.login || JSON.stringify(f.value))).join(', '));
    if (d.id) { const x = await fetch(base + '/api/issues/' + d.id, { method: 'DELETE', headers: H }); console.log('   xóa draft', d.id, x.status); }
  }
} catch (e) { console.log('LỖI', e.message); } app.quit(); });
