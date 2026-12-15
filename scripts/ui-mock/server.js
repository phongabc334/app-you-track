// Phục vụ src/renderer trên http://localhost:5179 và chèn mock-api.js trước app.js
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..', 'src', 'renderer');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
http.createServer((q, r) => {
  const name = q.url === '/' ? 'index.html' : q.url.slice(1);
  if (name === 'mock-alert.js') { r.setHeader('content-type', types['.js']); return r.end(fs.readFileSync(path.join(__dirname, 'mock-alert.js'))); }
  if (name === 'mock-api.js') { r.setHeader('content-type', types['.js']); return r.end(fs.readFileSync(path.join(__dirname, 'mock-api.js'))); }
  const f = path.join(root, path.basename(name));
  if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  let body = fs.readFileSync(f);
  if (name === 'index.html') body = body.toString().replace('<script src="app.js">', '<script src="mock-api.js"></script><script src="app.js">');
  if (name === 'alert.html') body = body.toString().replace('<script src="alert.js">', '<script src="mock-alert.js"></script><script src="alert.js">');
  r.setHeader('content-type', types[path.extname(f)] || 'text/plain'); r.end(body);
}).listen(5179, () => console.log('mock UI on :5179'));
