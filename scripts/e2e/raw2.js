const { app } = require('electron');
const store = require('../../src/store');
app.whenReady().then(async () => {
  const cfg = store.load(), token = store.getToken(cfg), base = cfg.baseUrl.replace(/\/+$/, '');
  const get = async p => { const r = await fetch(base + '/api' + p, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } }); return r.ok ? r.json() : `HTTP ${r.status} ${(await r.text()).slice(0, 300)}`; };
  const f = 'idReadable,customFields(name,$type,projectCustomField(canBeEmpty,defaultValues(name,login),field(fieldType(id)),bundle(values(name),aggregatedUsers(login,fullName))))';
  const r = await get('/issues?$top=1&fields=' + encodeURIComponent(f) + '&query=' + encodeURIComponent('project: AI'));
  if (typeof r === 'string') return console.log(r), app.quit();
  for (const c of r[0].customFields) { const p = c.projectCustomField || {}; console.log(c.name, '|', p.field?.fieldType?.id, '| canBeEmpty=' + p.canBeEmpty, '| values=' + (p.bundle?.values?.length ?? '-') + ' users=' + (p.bundle?.aggregatedUsers?.length ?? '-'), '| def=' + JSON.stringify(p.defaultValues)); }
  app.quit();
});
