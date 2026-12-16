const fs = require('fs');
const rd = f => fs.readFileSync(f, 'utf8');
const rep = (s, a, b, label) => { if (!s.includes(a)) throw new Error('không tìm thấy: ' + label); return s.replace(a, b); };

// ---- editor.js ----
let e = rd('src/renderer/editor.js');
e = rep(e, "    s = esc(s);\n    s = s.replace(/\\[([^\\]]+)\\]",
`    s = esc(s);
    // ảnh: ![mô tả](tên-file-đính-kèm){width=70%} — nạp ảnh thật ở hydrate()
    s = s.replace(/!\\[([^\\]]*)\\]\\(([^)\\s]+)\\)(?:\\{width=(\\d{1,4}(?:%|px)?)\\})?/g, (_, alt, src, w) =>
      '<img class="md-img" alt="' + alt + '" data-src="' + src + '"' + (w ? ' data-w="' + w + '"' : '') + '>');
    s = s.replace(/\\[([^\\]]+)\\]`, 'inline: image');
e = rep(e, "      case 'br': return '  \\n';", "      case 'br': return '  \\n';\n      case 'img': { const src = c.getAttribute('data-src'); return src ? `![${c.getAttribute('alt') || ''}](${src})${c.getAttribute('data-w') ? '{width=' + c.getAttribute('data-w') + '}' : ''}` : ''; }", 'htmlToMd img');
// hydrate + resolver
e = rep(e, "  // ---------- Chọn emoji ----------", `  // ---------- Ảnh đính kèm ----------
  // Ảnh trong mô tả/comment là tên file đính kèm; cần token để tải nên giao cho app (resolver) lấy rồi gắn dạng data URL.
  let resolver = null;
  const setImageResolver = fn => { resolver = fn; };
  async function hydrate(root) {
    for (const img of root.querySelectorAll('img.md-img[data-src]:not([data-done])')) {
      img.dataset.done = '1';
      if (img.dataset.w) img.style.width = img.dataset.w.endsWith('%') || img.dataset.w.endsWith('px') ? img.dataset.w : img.dataset.w + 'px';
      img.classList.add('loading');
      const src = img.dataset.src;
      Promise.resolve(resolver ? resolver(src) : null).then(url => {
        img.classList.remove('loading');
        if (url) img.src = url;
        else { img.classList.add('broken'); img.title = 'Không tải được ảnh: ' + src; }
      }).catch(() => { img.classList.remove('loading'); img.classList.add('broken'); img.title = 'Không tải được ảnh: ' + src; });
    }
  }
  const render = md => mdToHtml(md);
  const renderInto = (el, md) => { el.innerHTML = mdToHtml(md); hydrate(el); };

  // ---------- Chọn emoji ----------`, 'hydrate');
e = rep(e, "const setVisual = text => { vis.innerHTML = mdToHtml(text) || '<p><br></p>'; syncEmpty(); };", "const setVisual = text => { vis.innerHTML = mdToHtml(text) || '<p><br></p>'; syncEmpty(); hydrate(vis); };", 'setVisual');
e = rep(e, "return { createEditor, mdToHtml, htmlToMd, render: mdToHtml,", "return { createEditor, mdToHtml, htmlToMd, render, renderInto, hydrate, setImageResolver,", 'export');
fs.writeFileSync('src/renderer/editor.js', e);

// ---- youtrack.js ----
let y = rd('src/youtrack.js');
y = rep(y, "'comments(id,text,created,updated,deleted,author(fullName,login),reactions(id,reaction,author(login,fullName))),'", "'attachments(id,name,url,mimeType),' +\n          'comments(id,text,created,updated,deleted,author(fullName,login),attachments(id,name,url,mimeType),reactions(id,reaction,author(login,fullName))),'", 'detail fields');
y = rep(y, "  // Đính kèm file vào task (multipart/form-data)", `  // Tải file đính kèm (ảnh…) kèm token, trả về data URL để hiện trong giao diện (CSP chỉ cho nguồn nội bộ + data:)
  async fetchFile(urlPath, maxBytes = 15 * 1024 * 1024) {
    const u = new URL(urlPath, this.baseUrl + '/');
    if (u.origin !== new URL(this.baseUrl).origin) throw new Error('Chỉ tải file từ máy chủ YouTrack');
    const res = await fetch(u, { headers: { Authorization: \`Bearer \${this.token}\` }, signal: AbortSignal.timeout(30000) });
    log.info('http', \`← file \${u.pathname} \${res.status}\`);
    if (!res.ok) throw new Error('YouTrack ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('File quá lớn');
    const mime = (res.headers.get('content-type') || 'application/octet-stream').split(';')[0];
    if (!/^image\\//.test(mime)) throw new Error('Không phải ảnh');
    return \`data:\${mime};base64,\${buf.toString('base64')}\`;
  }

  // Đính kèm file vào task (multipart/form-data)`, 'fetchFile');
fs.writeFileSync('src/youtrack.js', y);

// ---- main / preload ----
let m = rd('src/main.js');
m = rep(m, "ipcMain.handle('tasks:detail'", "ipcMain.handle('file:image', (_e, url) => client().fetchFile(url));\nipcMain.handle('tasks:detail'", 'ipc');
fs.writeFileSync('src/main.js', m);
let p = rd('src/preload.js');
p = rep(p, "  taskDetail: call('tasks:detail'),", "  taskDetail: call('tasks:detail'),\n  fetchImage: call('file:image'),", 'preload');
fs.writeFileSync('src/preload.js', p);

// ---- index.html: cho phép ảnh data: ----
let h = rd('src/renderer/index.html');
h = rep(h, "script-src 'self'\">", "script-src 'self'; img-src 'self' data:\">", 'csp');
fs.writeFileSync('src/renderer/index.html', h);

// ---- app.js ----
let a = rd('src/renderer/app.js');
a = rep(a, "let meLogin = null, commentEd = null;", `let meLogin = null, commentEd = null, detailFiles = [], imgCache = new Map();
// Ảnh trong mô tả/comment: tên file đính kèm (hoặc đường dẫn /api/files/… của YouTrack) -> data URL
Ed.setImageResolver(src => {
  let path = null;
  if (/^https?:\\/\\//.test(src)) { try { const u = new URL(src), b = new URL(settings.baseUrl); if (u.origin === b.origin) path = u.pathname + u.search; } catch { /* bỏ qua */ } }
  else if (src.startsWith('/')) path = src;
  else { const name = decodeURIComponent(src); const f = [...detailFiles].reverse().find(x => x.name === name); path = f?.url || null; }
  if (!path) return null;
  if (!imgCache.has(path)) imgCache.set(path, api.fetchImage(path).catch(() => null));
  return imgCache.get(path);
});`, 'resolver');
a = rep(a, "    $('#d-desc').innerHTML = d.description ? Ed.render(d.description) : '<p class=\"muted\">(Không có mô tả)</p>';", "    detailFiles = [...(d.attachments || []), ...(d.comments || []).flatMap(c => c.attachments || [])];\n    if (d.description) Ed.renderInto($('#d-desc'), d.description); else $('#d-desc').innerHTML = '<p class=\"muted\">(Không có mô tả)</p>';", 'desc');
a = rep(a, "  body.innerHTML = Ed.render(c.text);", "  Ed.renderInto(body, c.text);", 'comment body');
fs.writeFileSync('src/renderer/app.js', a);

fs.appendFileSync('src/renderer/style.css', `
.md img.md-img { max-width:100%; height:auto; border-radius:6px; border:1px solid var(--bd); cursor:zoom-in; }
.md img.md-img.loading, .ed-vis img.md-img.loading { min-width:120px; min-height:60px; background:#f1f5f9; }
.md img.md-img.broken, .ed-vis img.md-img.broken { min-width:80px; min-height:40px; background:#fee2e2; }
`);
console.log('ok');
