const fs = require('fs');
const rd = f => fs.readFileSync(f, 'utf8');
const rep = (s, a, b, label) => { if (!s.includes(a)) throw new Error('không tìm thấy: ' + label); return s.replace(a, b); };

// youtrack.js: lấy thêm kiểu field + resolved
let y = rd('src/youtrack.js');
y = rep(y, "'id,idReadable,summary,description,created,updated,reporter(fullName),project(name),' +\n          'customFields(name,value(name,fullName,login,presentation,minutes)),' +",
  "'id,idReadable,summary,description,created,updated,resolved,reporter(fullName),project(name),' +\n          'customFields($type,name,value(name,fullName,login,presentation,minutes),projectCustomField(field(fieldType(id)))),' +", 'detail fields');
fs.writeFileSync('src/youtrack.js', y);

// app.js
let a = rd('src/renderer/app.js');
a = rep(a, `    const lab = v => (v && typeof v === 'object' ? v.name || v.fullName || v.login || v.presentation : v);
    const fields = (d.customFields || []).map(f => [f.name, lab(f.value)]).filter(([, v]) => v != null && v !== '');
    $('#d-meta').textContent = [\`Người báo cáo: \${d.reporter?.fullName || '?'}\`, ...fields.map(([k, v]) => \`\${k}: \${v}\`)].join(' · ');
`, `    renderMeta(d);
`, 'meta');
a = rep(a, "async function loadDetail() {", `// ---- Thông tin task (lưới nhãn / giá trị), thời gian hiển thị dạng ngày giờ ----
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const p2s = n => String(n).padStart(2, '0');
function fmtDateTime(ms) { const d = new Date(ms); return \`\${WD[d.getDay()]}, \${p2s(d.getDate())}/\${p2s(d.getMonth() + 1)}/\${d.getFullYear()} \${p2s(d.getHours())}:\${p2s(d.getMinutes())}\`; }
function fmtDateOnly(ms) { const d = new Date(ms); return \`\${WD[d.getUTCDay()]}, \${p2s(d.getUTCDate())}/\${p2s(d.getUTCMonth() + 1)}/\${d.getUTCFullYear()}\`; } // field kiểu date lưu 00:00 UTC
function fieldText(f) {
  const v = f.value, ft = f.projectCustomField?.field?.fieldType?.id || '';
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return null;
  if (typeof v === 'number') return ft === 'date' ? fmtDateOnly(v) : ft === 'date and time' || (v > 9e11 && /hạn|lúc|time|date|ngày/i.test(f.name)) ? fmtDateTime(v) : String(v);
  const one = x => x.fullName || x.name || x.presentation || x.login || (x.minutes != null ? Math.floor(x.minutes / 60) + 'h' + (x.minutes % 60 ? ' ' + (x.minutes % 60) + 'm' : '') : '');
  return Array.isArray(v) ? v.map(one).join(', ') : typeof v === 'object' ? one(v) : String(v);
}
function renderMeta(d) {
  const box = $('#d-meta');
  const cell = (label, text, cls = '') => { const c = el('div', 'f ' + cls); c.append(el('small', '', label), el('div', 'v', text)); return c; };
  const cells = [cell('Người báo cáo', d.reporter?.fullName || '?'), cell('Tạo lúc', fmtDateTime(d.created)), cell('Cập nhật', fmtDateTime(d.updated))];
  if (d.resolved) cells.push(cell('Đóng lúc', fmtDateTime(d.resolved), 'ok'));
  for (const f of d.customFields || []) {
    const t = fieldText(f);
    if (t == null) continue;
    const isDue = /^hạn$|due/i.test(f.name) && typeof f.value === 'number';
    cells.push(cell(f.name, t, isDue && !d.resolved && f.value < Date.now() ? 'over' : /^(trạng thái|state)$/i.test(f.name) ? 'state' : ''));
  }
  box.replaceChildren(...cells);
}
async function loadDetail() {`, 'renderMeta');
a = rep(a, "  $('#d-meta').textContent = 'Đang tải…';", "  $('#d-meta').replaceChildren(el('small', '', 'Đang tải…'));", 'loading');
a = rep(a, "  } catch (e) { $('#d-meta').textContent = 'Lỗi: ' + clean(e); }", "  } catch (e) { $('#d-meta').replaceChildren(el('small', '', 'Lỗi: ' + clean(e))); }", 'err');
// lightbox
a = rep(a, "document.addEventListener('click', e => { const i = e.target.closest?.('.md img.md-img'); if (i && i.src) i.classList.toggle('full'); });",
`document.addEventListener('click', e => { const i = e.target.closest?.('.md img.md-img'); if (i && i.src && i.classList.contains('md-img') && !i.classList.contains('broken')) openLightbox(i.src, i.alt); });
function openLightbox(src, alt) {
  const dlg = $('#lightbox'), img = $('#lb-img');
  img.src = src; img.alt = alt || '';
  img.classList.remove('actual');
  $('#lb-hint').textContent = 'Bấm vào ảnh để xem cỡ gốc · Esc hoặc bấm nền để đóng';
  dlg.showModal();
}
$('#lb-img').onclick = e => { e.stopPropagation(); const a = $('#lb-img').classList.toggle('actual'); $('#lb-hint').textContent = a ? 'Đang xem cỡ gốc (cuộn để di chuyển) · bấm lại để vừa khung' : 'Bấm vào ảnh để xem cỡ gốc · Esc hoặc bấm nền để đóng'; };
$('#lightbox').onclick = e => { if (e.target.id !== 'lb-img') $('#lightbox').close(); };
$('#lb-close').onclick = () => $('#lightbox').close();`, 'lightbox js');
fs.writeFileSync('src/renderer/app.js', a);

// index.html
let h = rd('src/renderer/index.html');
h = rep(h, '<div id="d-meta" class="meta"></div>', '<div id="d-meta" class="dgrid"></div>', 'meta div');
h = rep(h, '  <!-- Thêm bộ lọc -->', `  <!-- Xem ảnh phóng to -->
  <dialog id="lightbox">
    <button id="lb-close" title="Đóng (Esc)">✕</button>
    <div id="lb-stage"><img id="lb-img" alt=""></div>
    <div id="lb-hint"></div>
  </dialog>

  <!-- Thêm bộ lọc -->`, 'lightbox html');
fs.writeFileSync('src/renderer/index.html', h);

// css
let css = rd('src/renderer/style.css');
css = css.replace(".md img.md-img.full { max-width:none; width:auto !important; cursor:zoom-out; }\n", '');
css += `
/* ---- Thông tin task ---- */
.dgrid { display:grid; grid-template-columns:repeat(auto-fill,minmax(170px,1fr)); gap:10px 18px; margin:8px 0 12px; padding:12px 14px; background:var(--soft); border:1px solid var(--bd); border-radius:8px; }
.dgrid .f { min-width:0; }
.dgrid .f small { display:block; font-size:.8em; text-transform:uppercase; letter-spacing:.03em; color:var(--mut); margin-bottom:1px; }
.dgrid .f .v { font-weight:600; overflow-wrap:anywhere; }
.dgrid .f.over .v { color:var(--red); }
.dgrid .f.ok .v { color:var(--ok-tx); }
.dgrid .f.state .v { display:inline-block; padding:0 10px; border-radius:10px; background:var(--sel); }

/* ---- Xem ảnh phóng to ---- */
#lightbox { width:96vw; height:94vh; max-width:96vw; max-height:94vh; padding:0; border:0; background:#0b0f14; color:#e4e8ef; overflow:hidden; }
#lightbox[open] { display:flex; flex-direction:column; }
#lightbox::backdrop { background:rgba(0,0,0,.8); }
#lb-close { position:absolute; top:10px; right:12px; z-index:2; background:rgba(255,255,255,.15); color:#fff; border:0; font-size:16px; }
#lb-stage { flex:1; min-height:0; overflow:auto; display:grid; place-items:center; padding:8px; }
#lb-img { max-width:100%; max-height:100%; object-fit:contain; cursor:zoom-in; border-radius:4px; background:#fff; }
#lb-img.actual { max-width:none; max-height:none; cursor:zoom-out; }
#lb-stage:has(#lb-img.actual) { place-items:start; }
#lb-hint { text-align:center; padding:6px; font-size:.86em; color:#9aa6b8; }
`;
fs.writeFileSync('src/renderer/style.css', css);
console.log('ok');
