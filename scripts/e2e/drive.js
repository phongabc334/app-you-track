// Điều khiển cửa sổ Electron thật qua Chrome DevTools Protocol (Node có sẵn WebSocket).
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function connect(port = 9333) {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = list.find(p => p.type === 'page' && p.url.includes(process.env.TARGET || 'index.html'));
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(500);
  }
  throw new Error('Không kết nối được CDP');
}
async function main() {
  const ws = new WebSocket(await connect());
  await new Promise(r => (ws.onopen = r));
  let id = 0; const pend = new Map(); const logs = [];
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && pend.has(d.id)) pend.get(d.id)(d);
    if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
    if (d.method === 'Runtime.consoleAPICalled') logs.push('CONSOLE ' + d.params.args.map(a => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result.exceptionDetails ? 'ERR ' + JSON.stringify(r.result.exceptionDetails.exception?.description) : r.result.result.value; };
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(name, Buffer.from(r.result.data, 'base64')); };
  await send('Runtime.enable');
  const script = require(process.argv[2]);
  await script({ ev, shot, sleep, logs, send });
  console.log('LOGS', logs);
  ws.close(); process.exit(0);
}
main().catch(e => { console.error(e); process.exit(1); });
