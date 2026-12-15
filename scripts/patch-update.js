const fs = require('fs');
const rd = f => fs.readFileSync(f, 'utf8');
const wr = (f, s) => fs.writeFileSync(f, s);

let m = rd('src/main.js');
m = m.replace("const log = require('./logger');", "const log = require('./logger');\nconst updater = require('./updater');");
m = m.replace("  tray = new Tray(", `  updater.init({
    sendState: s => win && !win.isDestroyed() && win.webContents.send('update:state', s),
    beforeInstall: () => { quitting = true; },
    getCfg: () => cfg,
  });
  tray = new Tray(`);
m = m.replace("ipcMain.handle('log:info'", `ipcMain.handle('update:state', () => ({ ...updater.getState(), auto: updater.isAuto() }));
ipcMain.handle('update:check', () => updater.check());
ipcMain.handle('update:install', () => updater.install());
ipcMain.handle('update:download', () => updater.openDownload());
ipcMain.handle('log:info'`);
wr('src/main.js', m);

let p = rd('src/preload.js');
p = p.replace("  logInfo: call('log:info'),", `  updateState: call('update:state'),
  updateCheck: call('update:check'),
  updateInstall: call('update:install'),
  updateDownload: call('update:download'),
  onUpdate: cb => ipcRenderer.on('update:state', (_e, s) => cb(s)),
  logInfo: call('log:info'),`);
wr('src/preload.js', p);

let st = rd('src/store.js');
st = st.replace("  debugLog: false,", "  autoUpdate: true, // tự kiểm tra bản mới\n  debugLog: false,");
wr('src/store.js', st);

let h = rd('src/renderer/index.html');
h = h.replace('  </header>', '  </header>\n  <div id="update-bar" hidden><span id="update-text"></span><button id="update-btn" class="primary"></button><button id="update-later" title="Ẩn">✕</button></div>');
h = h.replace('        <h3>Nhật ký (log) để dò lỗi</h3>', `        <h3>Cập nhật ứng dụng</h3>
        <label class="row"><input id="s-autoupdate" type="checkbox"> Tự kiểm tra bản mới (khi mở app và mỗi 4 giờ)</label>
        <div class="actions"><button type="button" id="upd-check">Kiểm tra cập nhật ngay</button><span id="upd-info"></span></div>
        <small id="upd-help"></small>

        <h3>Nhật ký (log) để dò lỗi</h3>`);
wr('src/renderer/index.html', h);

let a = rd('src/renderer/app.js');
a = a.replace("debugLog: '#s-debuglog',", "debugLog: '#s-debuglog', autoUpdate: '#s-autoupdate',");
a += `
// ---------- Cập nhật ----------
function showUpdate(s) {
  const bar = $('#update-bar'), btn = $('#update-btn'), txt = $('#update-text');
  const info = {
    idle: '', checking: 'Đang kiểm tra bản mới…', uptodate: 'Bạn đang dùng bản mới nhất (' + s.current + ').',
    available: 'Có bản mới ' + s.version + ' (đang dùng ' + s.current + ').', downloading: 'Đang tải bản ' + s.version + '… ' + (s.percent || 0) + '%',
    ready: 'Đã tải xong bản ' + s.version + '.', error: 'Không kiểm tra được cập nhật: ' + (s.error || ''),
  }[s.status] || '';
  $('#upd-info').textContent = info;
  const show = ['available', 'downloading', 'ready'].includes(s.status) && $('#update-bar').dataset.hide !== s.version + s.status;
  bar.hidden = !show;
  btn.hidden = s.status === 'downloading';
  txt.textContent = info;
  if (s.status === 'ready') { btn.textContent = 'Khởi động lại để cập nhật'; btn.onclick = () => api.updateInstall(); }
  if (s.status === 'available') { btn.textContent = 'Tải bản mới'; btn.onclick = () => api.updateDownload(); }
  $('#update-later').onclick = () => { bar.dataset.hide = s.version + s.status; bar.hidden = true; };
}
api.onUpdate(showUpdate);
api.updateState().then(s => {
  showUpdate(s);
  $('#upd-help').textContent = s.auto
    ? 'Bản mới được tải ngầm; bạn chỉ cần bấm "Khởi động lại để cập nhật". Đang dùng phiên bản ' + s.current + '.'
    : 'Trên hệ điều hành này app chưa tự cài được bản mới (app chưa ký số): app báo khi có bản mới và mở trang tải. Đang dùng phiên bản ' + s.current + '.';
});
$('#upd-check').onclick = () => api.updateCheck();
`;
wr('src/renderer/app.js', a);

let pk = JSON.parse(rd('package.json'));
pk.version = '1.0.1';
pk.build.publish = [{ provider: 'github', owner: 'phongabc334', repo: 'app-you-track' }];
wr('package.json', JSON.stringify(pk, null, 2) + '\n');

let w = rd('.github/workflows/build.yml');
w = w.replace("            dist/*.dmg\n            dist/*.zip\n            dist/*.exe", "            dist/*.dmg\n            dist/*.zip\n            dist/*.exe\n            dist/*.blockmap\n            dist/latest*.yml");
wr('.github/workflows/build.yml', w);
console.log('ok');
