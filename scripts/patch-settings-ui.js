// Chia Cài đặt thành mục con + thêm giao diện (sáng/tối/tương phản cao, màu nhấn, font, cỡ chữ, gọn)
const fs = require('fs');
const R = 'src/renderer/';
const rd = f => fs.readFileSync(f, 'utf8');
const wr = (f, s) => fs.writeFileSync(f, s);
const rep = (s, a, b, label) => { if (!s.includes(a)) throw new Error('không tìm thấy: ' + label); return s.replace(a, b); };

// ================= theme.css =================
wr(R + 'theme.css', `/* Biến màu của giao diện. data-theme: light | dark | contrast (đặt bởi theme.js) */
:root, [data-theme=light] {
  --bg:#f5f6f8; --card:#fff; --bd:#e2e5ea; --bd2:#cbd5e1; --tx:#1c2430; --mut:#6b7686; --mut2:#94a3b8;
  --pri:#2563eb; --red:#dc2626; --amb:#d97706;
  --soft:#f8fafc; --soft2:#eef2f7; --hl:#eff6ff; --sel:#e0e7ff;
  --red-bg:#fef2f2; --red-bd:#fecaca; --red-tx:#b91c1c;
  --amb-bg:#fffbeb; --amb-bd:#fde68a; --amb-tx:#92400e;
  --ok-bg:#dcfce7; --ok-tx:#166534; --ind-tx:#3730a3; --info-bd:#bfdbfe; --info-tx:#1e3a8a;
  --font:"Segoe UI",system-ui,sans-serif; --fs:14px; color-scheme:light;
}
[data-theme=dark] {
  --bg:#11151b; --card:#1a2029; --bd:#2b3441; --bd2:#3a4556; --tx:#e4e8ef; --mut:#9aa6b8; --mut2:#6b7a90;
  --red:#f87171; --amb:#fbbf24;
  --soft:#212935; --soft2:#2a3442; --hl:#1c2a45; --sel:#2b3868;
  --red-bg:#3a1c20; --red-bd:#6b2a2e; --red-tx:#fca5a5;
  --amb-bg:#392d12; --amb-bd:#6b5420; --amb-tx:#fcd34d;
  --ok-bg:#14302a; --ok-tx:#86efac; --ind-tx:#a5b4fc; --info-bd:#2d4a7a; --info-tx:#bcd3ff;
  color-scheme:dark;
}
[data-theme=contrast] {
  --bg:#000; --card:#0a0a0a; --bd:#fff; --bd2:#fff; --tx:#fff; --mut:#e5e5e5; --mut2:#cfcfcf;
  --red:#ff6b6b; --amb:#ffd23f;
  --soft:#161616; --soft2:#262626; --hl:#001a40; --sel:#0033a0;
  --red-bg:#400000; --red-bd:#ff6b6b; --red-tx:#ffb3b3;
  --amb-bg:#3d3000; --amb-bd:#ffd23f; --amb-tx:#ffe58a;
  --ok-bg:#003d1f; --ok-tx:#7dffb0; --ind-tx:#c3ccff; --info-bd:#4da3ff; --info-tx:#cfe6ff;
  color-scheme:dark;
}
body { font:var(--fs) var(--font); }
`);

// ================= theme.js =================
wr(R + 'theme.js', `// Áp dụng giao diện (dùng chung cho cửa sổ chính và popup cảnh báo)
const Theme = (() => {
  const ACCENTS = { blue: '#2563eb', violet: '#7c3aed', green: '#16a34a', orange: '#ea580c', pink: '#db2777', teal: '#0d9488' };
  const FONTS = {
    system: ['Mặc định (Segoe UI / hệ thống)', '"Segoe UI",system-ui,-apple-system,sans-serif'],
    arial: ['Arial', 'Arial,Helvetica,sans-serif'],
    tahoma: ['Tahoma', 'Tahoma,Verdana,sans-serif'],
    verdana: ['Verdana', 'Verdana,Geneva,sans-serif'],
    calibri: ['Calibri', 'Calibri,"Segoe UI",sans-serif'],
    georgia: ['Georgia (có chân)', 'Georgia,"Times New Roman",serif'],
    mono: ['Consolas (đơn cách)', 'Consolas,"Cascadia Mono","Courier New",monospace'],
  };
  const DEFAULTS = { theme: 'system', accent: 'blue', font: 'system', fontSize: 14, compact: false };
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  let cur = { ...DEFAULTS };

  function apply(ui) {
    cur = { ...DEFAULTS, ...(ui || {}) };
    const root = document.documentElement;
    const t = cur.theme === 'system' ? (mq && mq.matches ? 'dark' : 'light') : cur.theme;
    root.dataset.theme = t;
    root.style.setProperty('--pri', ACCENTS[cur.accent] || ACCENTS.blue);
    root.style.setProperty('--font', (FONTS[cur.font] || FONTS.system)[1]);
    root.style.setProperty('--fs', Math.min(20, Math.max(11, Number(cur.fontSize) || 14)) + 'px');
    document.body && document.body.classList.toggle('compact', !!cur.compact);
    if (!document.body) document.addEventListener('DOMContentLoaded', () => document.body.classList.toggle('compact', !!cur.compact), { once: true });
  }
  if (mq) mq.addEventListener('change', () => cur.theme === 'system' && apply(cur));
  return { apply, ACCENTS, FONTS, DEFAULTS, get: () => ({ ...cur }) };
})();
`);

// ================= style.css =================
let css = rd(R + 'style.css');
css = css.replace(/^:root \{[^\n]*\n/, '');
css = css.replace(/^body \{[^\n]*\n/m, 'body { margin:0; background:var(--bg); color:var(--tx); }\n');
const map = [
  ['background:#fff', 'background:var(--card)'],
  ['#f8fafc', 'var(--soft)'], ['#f1f5f9', 'var(--soft)'],
  ['#eef2f7', 'var(--soft2)'], ['#eef2fb', 'var(--soft2)'], ['#e2e8f0', 'var(--soft2)'],
  ['#e0e7ff', 'var(--sel)'], ['#eff6ff', 'var(--hl)'],
  ['#fee2e2', 'var(--red-bg)'], ['#fef2f2', 'var(--red-bg)'], ['#fecaca', 'var(--red-bd)'], ['#b91c1c', 'var(--red-tx)'],
  ['#fef3c7', 'var(--amb-bg)'], ['#fffbeb', 'var(--amb-bg)'], ['#fde68a', 'var(--amb-bd)'], ['#92400e', 'var(--amb-tx)'], ['#b45309', 'var(--amb-tx)'],
  ['#dcfce7', 'var(--ok-bg)'], ['#166534', 'var(--ok-tx)'], ['#3730a3', 'var(--ind-tx)'],
  ['#bfdbfe', 'var(--info-bd)'], ['#1e3a8a', 'var(--info-tx)'],
  ['#2563eb', 'var(--pri)'], ['#3b82f6', 'var(--pri)'], ['#6366f1', 'var(--pri)'],
  ['#94a3b8', 'var(--mut2)'], ['#cbd5e1', 'var(--bd2)'], ['#475569', 'var(--mut)'],
];
for (const [a, b] of map) css = css.split(a).join(b);
css = css.replace(/font-size:(\d+)px/g, (m, n) => ({ 12: 'font-size:.86em', 13: 'font-size:.93em', 16: 'font-size:1.15em', 18: 'font-size:1.3em' }[n] || m));
css += `
/* ---- Chế độ gọn ---- */
body.compact li.task { padding:5px 10px; gap:8px; }
body.compact ul { gap:4px; }
body.compact main { padding:8px 14px; }
body.compact header { padding:5px 14px; }
body.compact button { padding:3px 9px; }
body.compact form { gap:8px; padding:14px; }

/* ---- Cài đặt: mục con ---- */
#tab-settings { display:grid; grid-template-columns:170px 1fr; gap:16px; align-items:start; max-width:960px; }
#tab-settings[hidden] { display:none !important; }
.setnav { display:grid; gap:4px; position:sticky; top:8px; }
.setnav button { text-align:left; padding:8px 12px; }
.sset { display:grid; gap:12px; }
#set-form { max-width:620px; }
.setfoot { position:sticky; bottom:0; background:var(--card); padding-top:8px; border-top:1px solid var(--bd); }

/* ---- Giao diện ---- */
.seg { display:flex; flex-wrap:wrap; gap:6px; }
.seg button.on { background:var(--pri); color:#fff; border-color:var(--pri); }
.swatches { display:flex; gap:8px; flex-wrap:wrap; }
.swatches button { width:30px; height:30px; padding:0; border-radius:50%; border:2px solid var(--bd); }
.swatches button.on { outline:2px solid var(--tx); outline-offset:2px; }
.preview { border:1px solid var(--bd); border-radius:8px; padding:12px; background:var(--bg); display:grid; gap:8px; }
.preview .pv-row { display:flex; gap:8px; align-items:center; background:var(--card); border:1px solid var(--bd); border-left:4px solid var(--red); border-radius:8px; padding:8px 12px; }
.fsrow { display:flex; align-items:center; gap:10px; }
.fsrow input[type=range] { flex:1; padding:0; }
`;
wr(R + 'style.css', css);

// alert.css dùng biến
let ac = rd(R + 'alert.css');
ac = ac.replace('html, body { margin:0; background:#fff; font:13px "Segoe UI",sans-serif; color:#1c2430; overflow:hidden; }', 'html, body { margin:0; background:var(--card); font:calc(var(--fs) - 1px) var(--font); color:var(--tx); overflow:hidden; }')
  .replace('border:2px solid #2563eb', 'border:2px solid var(--pri)').replace('border-bottom:1px solid #e2e5ea', 'border-bottom:1px solid var(--bd)')
  .replace('color:#4b5563', 'color:var(--mut)').replace('.item b { color:#2563eb', '.item b { color:var(--pri)')
  .replace('border:1px solid #d1d5db; background:#fff;', 'border:1px solid var(--bd); background:var(--card); color:var(--tx);')
  .replace('button:hover { background:#eef2fb; }', 'button:hover { background:var(--soft2); }')
  .replace('button.primary { background:#2563eb; color:#fff; border-color:#2563eb; }', 'button.primary { background:var(--pri); color:#fff; border-color:var(--pri); }');
wr(R + 'alert.css', ac);

// ================= alert.html / alert.js =================
let ah = rd(R + 'alert.html');
ah = rep(ah, '<link rel="stylesheet" href="alert.css">', '<link rel="stylesheet" href="theme.css">\n  <link rel="stylesheet" href="alert.css">', 'alert css');
ah = rep(ah, '<script src="alert.js"></script>', '<script src="theme.js"></script>\n  <script src="alert.js"></script>', 'alert js');
wr(R + 'alert.html', ah);
let aj = rd(R + 'alert.js');
aj = rep(aj, "alertApi.onAlerts(({ alerts, snoozeMinutes }) => {", "alertApi.onAlerts(({ alerts, snoozeMinutes, ui }) => {\n  Theme.apply(ui);", 'alert.js');
wr(R + 'alert.js', aj);

// ================= index.html =================
let h = rd(R + 'index.html');
h = rep(h, '<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="theme.css">\n  <link rel="stylesheet" href="style.css">', 'css link');
h = rep(h, '  <script src="../rules.js"></script>', '  <script src="theme.js"></script>\n  <script src="../rules.js"></script>', 'theme script');
const s = h.indexOf('    <section id="tab-settings" hidden>');
const e = h.indexOf('</section>', s) + '</section>'.length;
const pick = (from, to) => { const a = h.indexOf(from, s), b = h.indexOf(to, a); if (a < 0 || b < 0) throw new Error('pick ' + from); return h.slice(a, b); };
const conn = pick('        <h3>Kết nối</h3>', '        <h3>Chu kỳ &amp; giờ làm việc</h3>');
const cycle = pick('        <h3>Chu kỳ &amp; giờ làm việc</h3>', '        <h3>Loại nhắc nhở</h3>').replace('Chu kỳ &amp; giờ làm việc', 'Chu kỳ &amp; giờ làm việc');
let kinds = pick('        <h3>Loại nhắc nhở</h3>', '        <h3>Nghỉ phép / công tác</h3>');
const autoLine = '        <label class="row"><input id="s-auto" type="checkbox"> Tự khởi động cùng Windows</label>\n';
kinds = rep(kinds, autoLine, '', 'auto line');
const leave = pick('        <h3>Nghỉ phép / công tác</h3>', '        <h3>Cập nhật ứng dụng</h3>');
const upd = pick('        <h3>Cập nhật ứng dụng</h3>', '        <h3>Nhật ký (log) để dò lỗi</h3>').replace('        <h3>Cập nhật ứng dụng</h3>\n', '');
const logs = pick('        <h3>Nhật ký (log) để dò lỗi</h3>', '        <div class="actions">\n          <button type="button" id="s-test">').replace('        <h3>Nhật ký (log) để dò lỗi</h3>\n', '');

const ui = `        <h3>Giao diện</h3>
        <small>Thay đổi được áp dụng và lưu ngay, không cần bấm Lưu.</small>
        <div class="blk"><span class="lbl">Chủ đề</span>
          <div class="seg" id="ui-theme">
            <button type="button" data-v="light">☀️ Sáng</button>
            <button type="button" data-v="dark">🌙 Tối</button>
            <button type="button" data-v="system">🖥 Theo hệ thống</button>
            <button type="button" data-v="contrast">◐ Tương phản cao</button>
          </div>
        </div>
        <div class="blk"><span class="lbl">Màu nhấn</span><div class="swatches" id="ui-accent"></div></div>
        <label>Font chữ <select id="ui-font"></select></label>
        <div class="blk"><span class="lbl">Cỡ chữ: <b id="ui-fs-val"></b></span>
          <div class="fsrow"><small>A</small><input id="ui-fs" type="range" min="12" max="18" step="1"><big>A</big></div>
        </div>
        <label class="row"><input id="ui-compact" type="checkbox"> Giao diện gọn (khoảng cách nhỏ hơn, hiện được nhiều dòng hơn)</label>
        <div class="preview">
          <small>Xem trước</small>
          <div class="pv-row"><b class="key">GAME-1</b><div style="flex:1">Ví dụ một dòng task</div><span class="badge over">Quá hạn</span></div>
          <div class="actions"><button type="button" class="primary">Nút chính</button><button type="button">Nút thường</button></div>
        </div>
        <div class="actions"><button type="button" id="ui-reset">Đặt lại giao diện mặc định</button></div>
`;
// style="flex:1" bị CSP chặn -> dùng class
const uiSafe = ui.replace('<div style="flex:1">Ví dụ một dòng task</div>', '<div class="grow">Ví dụ một dòng task</div>');

const section = (id, title, body) => `        <div class="sset" data-sec="${id}" ${id === 'general' ? '' : 'hidden'}>\n${body}        </div>\n`;
const newSettings = `    <section id="tab-settings" hidden>
      <nav class="setnav">
        <button type="button" data-sec="general" class="active">⚙️ Chung</button>
        <button type="button" data-sec="notify">🔔 Thông báo</button>
        <button type="button" data-sec="ui">🎨 Giao diện</button>
        <button type="button" data-sec="update">⬆️ Cập nhật</button>
        <button type="button" data-sec="log">🧾 Nhật ký</button>
      </nav>
      <form id="set-form">
${section('general', '', conn + '\n        <h3>Khởi động</h3>\n' + autoLine)}${section('notify', '', cycle + kinds + leave)}${section('ui', '', uiSafe)}${section('update', '', '        <h3>Cập nhật ứng dụng</h3>\n' + upd)}${section('log', '', '        <h3>Nhật ký (log) để dò lỗi</h3>\n' + logs)}
        <div class="actions setfoot">
          <button type="button" id="s-test">Kiểm tra kết nối</button>
          <button class="primary">Lưu</button>
          <span id="s-msg"></span>
        </div>
      </form>
    </section>`;
h = h.slice(0, s) + newSettings + h.slice(e);
wr(R + 'index.html', h);
fs.appendFileSync(R + 'style.css', '.grow { flex:1; }\n');

// ================= app.js =================
let a = rd(R + 'app.js');
// nav chính: không ảnh hưởng nav con (nav.setnav là <nav> -> chọn nav cụ thể)
a = a.split("$$('nav button')").join("$$('header nav button')");
a = rep(a, "  settings = await api.getSettings();\n  fillSettings();", "  settings = await api.getSettings();\n  Theme.apply(settings.ui);\n  fillSettings();", 'apply theme on start');
a += `
// ---------- Cài đặt: mục con ----------
function showSec(sec) {
  $$('.setnav button').forEach(b => b.classList.toggle('active', b.dataset.sec === sec));
  $$('.sset').forEach(s => { s.hidden = s.dataset.sec !== sec; });
  if (sec === 'log') refreshLogInfo();
}
$$('.setnav button').forEach(b => b.onclick = () => showSec(b.dataset.sec));

// ---------- Giao diện ----------
const uiNow = () => ({ ...Theme.DEFAULTS, ...(settings.ui || {}) });
function paintUi() {
  const u = uiNow();
  $$('#ui-theme button').forEach(b => b.classList.toggle('on', b.dataset.v === u.theme));
  $$('#ui-accent button').forEach(b => b.classList.toggle('on', b.dataset.v === u.accent));
  $('#ui-font').value = u.font;
  $('#ui-fs').value = u.fontSize;
  $('#ui-fs-val').textContent = u.fontSize + ' px';
  $('#ui-compact').checked = !!u.compact;
}
async function setUi(patch) {
  settings.ui = { ...uiNow(), ...patch };
  Theme.apply(settings.ui);
  paintUi();
  try { await api.saveUi(settings.ui); } catch (e) { $('#s-msg').textContent = 'Lỗi lưu giao diện: ' + clean(e); }
}
for (const [k, c] of Object.entries(Theme.ACCENTS)) {
  const b = el('button'); b.type = 'button'; b.dataset.v = k; b.title = k; b.style.background = c;
  b.onclick = () => setUi({ accent: k });
  $('#ui-accent').append(b);
}
for (const [k, [name]] of Object.entries(Theme.FONTS)) $('#ui-font').add(new Option(name, k));
$$('#ui-theme button').forEach(b => b.onclick = () => setUi({ theme: b.dataset.v }));
$('#ui-font').onchange = e => setUi({ font: e.target.value });
$('#ui-fs').oninput = e => { $('#ui-fs-val').textContent = e.target.value + ' px'; Theme.apply({ ...uiNow(), fontSize: Number(e.target.value) }); };
$('#ui-fs').onchange = e => setUi({ fontSize: Number(e.target.value) });
$('#ui-compact').onchange = e => setUi({ compact: e.target.checked });
$('#ui-reset').onclick = () => setUi({ ...Theme.DEFAULTS });
paintUi();
`;
// khi settings nạp xong cần paintUi: fillSettings gọi sau getSettings; thêm hook
a = rep(a, "  Theme.apply(settings.ui);\n  fillSettings();", "  Theme.apply(settings.ui);\n  fillSettings();\n  paintUi();", 'paintUi hook');
wr(R + 'app.js', a);

// ================= main / preload / store =================
let st = rd('src/store.js');
st = rep(st, "  autoUpdate: true,", "  ui: { theme: 'system', accent: 'blue', font: 'system', fontSize: 14, compact: false }, // giao diện\n  autoUpdate: true,", 'store ui');
wr('src/store.js', st);
let m = rd('src/main.js');
m = rep(m, "ipcMain.handle('update:state'", "ipcMain.handle('ui:save', (_e, ui) => { cfg.ui = { ...cfg.ui, ...ui }; store.save(cfg); if (alertWin && !alertWin.isDestroyed() && alertReady) sendAlerts(); return cfg.ui; });\nipcMain.handle('update:state'", 'ipc ui');
m = rep(m, "    snoozeMinutes: cfg.snoozeMinutes,\n", "    snoozeMinutes: cfg.snoozeMinutes,\n    ui: cfg.ui,\n", 'sendAlerts ui');
wr('src/main.js', m);
let p = rd('src/preload.js');
p = rep(p, "  updateState: call('update:state'),", "  saveUi: call('ui:save'),\n  updateState: call('update:state'),", 'preload');
wr('src/preload.js', p);
console.log('ok');
