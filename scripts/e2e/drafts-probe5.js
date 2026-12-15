// Dò field bắt buộc theo từng Loại việc bằng draft: commit draft (không tiêu đề) -> server báo field thiếu đầu tiên -> điền tạm -> lặp.
const { app } = require('electron');
const store = require('../../src/store');
const { YouTrack } = require('../../src/youtrack');
app.whenReady().then(async () => { try {
  const cfg = store.load(), tok = store.getToken(cfg), base = cfg.baseUrl.replace(/\/$/, '');
  const H = { Authorization: 'Bearer ' + tok, Accept: 'application/json', 'Content-Type': 'application/json' };
  const c = new YouTrack({ baseUrl: cfg.baseUrl, token: tok, dueField: 'Hạn', stateField: cfg.stateField });
  const PID = process.argv.find(a => /^0-\d$/.test(a)) || '0-6';
  const pf = await c.projectFields(PID); const byName = n => pf.find(f => f.name === n);
  const me = await c.me();
  const sample = f => {
    if (f.kind === 'user') return me.login;
    if (f.kind === 'select') return f.options[0]?.value;
    if (f.kind === 'datetime') { const d = new Date(); d.setDate(d.getDate() + 3); while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d.getTime(); }
    if (f.kind === 'date') return Date.now();
    if (f.kind === 'period') return '1h';
    if (f.kind === 'number') return 1;
    return 'x';
  };
  for (const type of ['Feature', 'Task', 'Bug', 'User Story']) {
    const d = await (await fetch(base + '/api/users/me/drafts?fields=id', { method: 'POST', headers: H, body: JSON.stringify({ project: { id: PID } }) })).json();
    await c.req('/issues/' + d.id, { method: 'POST', query: { fields: 'id' }, body: { customFields: [c.buildField({ name: 'Loại việc', ft: byName('Loại việc').ft, value: type })] } });
    const required = [];
    for (let i = 0; i < 15; i++) {
      const r = await fetch(base + '/api/issues?draftId=' + d.id + '&fields=id,idReadable', { method: 'POST', headers: H, body: JSON.stringify({ summary: '' }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { console.log('!!! ĐÃ TẠO ISSUE', j.idReadable, '→ xóa'); await fetch(base + '/api/issues/' + j.id, { method: 'DELETE', headers: H }); break; }
      if (j.error !== 'Field required') { console.log('  dừng:', r.status, j.error, '-', j.error_description); break; }
      const f = byName(j.error_field);
      required.push(j.error_field);
      if (!f) { console.log('  không biết field', j.error_field); break; }
      await c.req('/issues/' + d.id, { method: 'POST', query: { fields: 'id' }, body: { customFields: [c.buildField({ name: f.name, ft: f.ft, value: sample(f) })] } });
    }
    console.log(type, '→ bắt buộc:', required.join(', '));
    await fetch(base + '/api/issues/' + d.id, { method: 'DELETE', headers: H }).catch(() => {});
  }
} catch (e) { console.log('LỖI', e.message); } app.quit(); });
