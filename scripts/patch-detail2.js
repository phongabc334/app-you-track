const fs = require('fs');
const rd = f => fs.readFileSync(f, 'utf8');
const rep = (s, a, b, label) => { if (!s.includes(a)) throw new Error('không tìm thấy: ' + label); return s.replace(a, b); };

let y = rd('src/youtrack.js');
y = rep(y, "issues(idReadable,summary,resolved))',", "issues(id,idReadable,summary,resolved))',", 'links id');
fs.writeFileSync('src/youtrack.js', y);

// editor.js: <https://...> là autolink (markdown), link bấm được
let e = rd('src/renderer/editor.js');
e = rep(e, "    s = s.replace(/(^|[\\s(])(https?:\\/\\/[^\\s<)]+)/g,", "    s = s.replace(/&lt;(https?:\\/\\/[^\\s&]+)&gt;/g, '<a href=\"$1\">$1</a>');\n    s = s.replace(/(^|[\\s(])(https?:\\/\\/[^\\s<)]+)/g,", 'autolink');
fs.writeFileSync('src/renderer/editor.js', e);

let a = rd('src/renderer/app.js');
a = rep(a, "async function openDetail(t) {\n  detailId = t.id;\n  $('#d-title').textContent = `${t.key} — ${t.summary}`;",
`let detailStack = [], detailCur = null;
const webUrl = key => (settings.baseUrl || '').replace(/\\/+$/, '') + '/issue/' + key;
async function openDetail(t, { push = false } = {}) {
  if (push && detailCur) detailStack.push(detailCur);
  else if (!push && !$('#detail').open) detailStack = [];
  detailCur = t;
  detailId = t.id;
  $('#d-back').hidden = !detailStack.length;
  $('#d-back').textContent = detailStack.length ? '← ' + detailStack[detailStack.length - 1].key : '';
  $('#d-web').onclick = () => api.openUrl(webUrl(t.key));
  $('#d-title').textContent = \`\${t.key} — \${t.summary}\`;`, 'openDetail');
a = rep(a, "  $('#detail').showModal();\n  if (!meLogin)", "  if (!$('#detail').open) $('#detail').showModal();\n  $('#detail').scrollTop = 0;\n  if (!meLogin)", 'showModal');
a = rep(a, "      l.issues.forEach((i, n) => { p.append(el(i.resolved ? 's' : 'span', '', i.idReadable + ' ' + i.summary)); if (n < l.issues.length - 1) p.append(document.createTextNode(' · ')); });",
`      l.issues.forEach((i, n) => {
        const a = el('a', 'ilink' + (i.resolved ? ' done' : ''), i.idReadable + ' — ' + i.summary);
        a.href = '#'; a.title = 'Mở chi tiết ' + i.idReadable + ' (giữ Ctrl để mở trên web)';
        a.onclick = ev => { ev.preventDefault(); if (ev.ctrlKey) api.openUrl(webUrl(i.idReadable)); else openDetail({ id: i.id, key: i.idReadable, summary: i.summary }, { push: true }); };
        p.append(a);
        if (n < l.issues.length - 1) p.append(document.createElement('br'));
      });`, 'links');
a = rep(a, "$('#d-close').onclick = () => $('#detail').close();", "$('#d-close').onclick = () => $('#detail').close();\n$('#d-back').onclick = () => { const prev = detailStack.pop(); if (prev) openDetail(prev); };", 'back');
// Ctrl+click link trong ô soạn thảo
a = rep(a, "  const a = e.target.closest?.('.md a[href]');", "  const a = e.target.closest?.('.md a[href], .ed-vis a[href]');\n  if (a && a.closest('.ed-vis') && !(e.ctrlKey || e.metaKey)) return; // trong ô soạn thảo: giữ Ctrl để mở link", 'ctrl link');
fs.writeFileSync('src/renderer/app.js', a);

let h = rd('src/renderer/index.html');
h = rep(h, '<div class="dhead"><h2 id="d-title"></h2><button id="d-close">✕</button></div>', '<div class="dhead"><button id="d-back" hidden></button><h2 id="d-title"></h2><button id="d-web" title="Mở task này trên web YouTrack">↗ Web</button><button id="d-close">✕</button></div>', 'dhead');
fs.writeFileSync('src/renderer/index.html', h);

let c = rd('src/renderer/style.css');
c = rep(c, "dialog { border:1px solid var(--bd); border-radius:10px; padding:18px 20px; width:640px; max-width:92vw; max-height:88vh; color:var(--tx); }", "dialog { border:1px solid var(--bd); border-radius:10px; padding:18px 20px; width:640px; max-width:92vw; max-height:88vh; color:var(--tx); background:var(--card); }", 'dialog');
c += `
/* ---- Màn chi tiết: to theo kích thước màn hình ---- */
#detail { width:min(1280px, 94vw); max-width:94vw; height:92vh; max-height:92vh; }
#detail[open] { display:flex; flex-direction:column; }
#detail > * { flex:none; }
#detail #d-desc { flex:1 1 auto; min-height:90px; max-height:42vh; }
#detail #d-comments { flex:1 1 auto; min-height:60px; max-height:none; overflow:auto; }
#detail { overflow-y:auto; }
.dhead h2 { overflow-wrap:anywhere; }
.dhead button { white-space:nowrap; }
a.ilink { color:var(--pri); text-decoration:none; cursor:pointer; }
a.ilink:hover { text-decoration:underline; }
a.ilink.done { text-decoration:line-through; opacity:.7; }
`;
fs.writeFileSync('src/renderer/style.css', c);
console.log('ok');
