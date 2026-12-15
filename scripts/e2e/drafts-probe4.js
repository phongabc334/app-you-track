// Thử "commit" draft rỗng (không có tiêu đề) để xem server báo field bắt buộc thế nào. Không tạo issue vì thiếu summary.
const { app } = require('electron');
const store = require('../../src/store');
app.whenReady().then(async () => { try {
  const cfg = store.load(), tok = store.getToken(cfg), base = cfg.baseUrl.replace(/\/$/, '');
  const H = { Authorization: 'Bearer ' + tok, Accept: 'application/json', 'Content-Type': 'application/json' };
  const mk = async type => {
    const d = await (await fetch(base + '/api/users/me/drafts?fields=id', { method: 'POST', headers: H, body: JSON.stringify({ project: { id: '0-6' } }) })).json();
    if (type) await fetch(base + '/api/issues/' + d.id, { method: 'POST', headers: H, body: JSON.stringify({ customFields: [{ name: 'Loại việc', $type: 'SingleEnumIssueCustomField', value: { name: type } }] }) });
    return d.id;
  };
  for (const type of [null, 'Bug']) {
    const id = await mk(type);
    const r = await fetch(base + '/api/issues?draftId=' + id + '&fields=id,idReadable', { method: 'POST', headers: H, body: JSON.stringify({ summary: '' }) });
    console.log('Loại', type || 'Task', r.status, (await r.text()).slice(0, 600));
    await fetch(base + '/api/issues/' + id, { method: 'DELETE', headers: H });
  }
} catch (e) { console.log('LỖI', e.message); } app.quit(); });
