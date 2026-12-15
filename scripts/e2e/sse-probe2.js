const { app } = require('electron');
const store = require('../../src/store');
app.whenReady().then(async () => {
  const cfg = store.load(), tok = store.getToken(cfg), base = cfg.baseUrl.replace(/\/$/, '');
  const H = { Authorization: 'Bearer ' + tok, Accept: 'application/json', 'Content-Type': 'application/json' };
  const api = async (p, o = {}) => (await fetch(base + p, { headers: H, ...o })).json();
  const [iss] = await api('/api/issues?fields=id,idReadable&query=' + encodeURIComponent('issue id: AI-40'));
  const j = await api('/api/issueListSubscription?fields=ticket', { method: 'POST', body: JSON.stringify({ query: 'for: me #Unresolved', issues: [{ id: iss.id, matches: true }], subscribe: true }) });
  const fields = 'issue(id,idReadable,summary,updated),added,removed,count';
  const s = await fetch(base + '/api/eventSourceBus?ticket=' + encodeURIComponent(j.ticket) + '&fields=' + encodeURIComponent(fields), { headers: { Authorization: 'Bearer ' + tok, Accept: 'text/event-stream' } });
  console.log('sse', s.status);
  const rd = s.body.getReader(), dec = new TextDecoder(), t0 = Date.now();
  setTimeout(() => { console.log('hết giờ'); app.quit(); }, 40000);
  setTimeout(async () => { console.log('>> sửa tiêu đề AI-40'); await api('/api/issues/' + iss.id + '?fields=id', { method: 'POST', body: JSON.stringify({ summary: '[TEST app] bug giao cho tôi (sửa)' }) }); }, 8000);
  for (;;) { const { value, done } = await rd.read(); if (done) break; console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', JSON.stringify(dec.decode(value)).slice(0, 400)); }
  app.quit();
});
