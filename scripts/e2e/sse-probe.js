// CHỈ ĐỌC: thử đăng ký SSE giống giao diện web để xem sự kiện đẩy về.
const { app } = require('electron');
const store = require('../../src/store');
app.whenReady().then(async () => {
  const cfg = store.load(), tok = store.getToken(cfg), base = cfg.baseUrl.replace(/\/$/, '');
  const H = { Authorization: 'Bearer ' + tok, Accept: 'application/json', 'Content-Type': 'application/json' };
  const r = await fetch(base + '/api/issueListSubscription?fields=ticket', { method: 'POST', headers: H, body: JSON.stringify({ query: 'for: me #Unresolved', issues: [], subscribe: true }) });
  const j = await r.json(); console.log('subscribe', r.status, JSON.stringify(j).slice(0, 120));
  if (!j.ticket) return app.quit();
  const fields = 'issue(id,idReadable,summary,updated,resolved),added,removed';
  const u = base + '/api/eventSourceBus?ticket=' + encodeURIComponent(j.ticket) + '&fields=' + encodeURIComponent(fields) + '&omitEventNames=true';
  const s = await fetch(u, { headers: { Authorization: 'Bearer ' + tok, Accept: 'text/event-stream' } });
  console.log('sse', s.status, s.headers.get('content-type'));
  const rd = s.body.getReader(), dec = new TextDecoder(); const t0 = Date.now();
  setTimeout(() => { console.log('hết thời gian chờ'); app.quit(); }, 45000);
  for (;;) { const { value, done } = await rd.read(); if (done) break; console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', JSON.stringify(dec.decode(value)).slice(0, 300)); }
  app.quit();
});
