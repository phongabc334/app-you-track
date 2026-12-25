// Tự cập nhật.
// - Windows (bản đã cài): electron-updater tải bản mới từ GitHub Releases ở nền, bấm "Khởi động lại để cập nhật" là xong.
// - macOS (bản đã cài trong thư mục ghi được): app chưa ký số nên không dùng được Squirrel.Mac; tự tải file .zip của Release,
//   giải nén, kiểm tra rồi thay thư mục .app khi người dùng bấm "Khởi động lại để cập nhật" hoặc khi thoát app.
// - Ubuntu (bản cài từ .deb): electron-updater tải ở nền, bấm nút thì cài bằng dpkg qua pkexec (hệ thống hỏi mật khẩu).
// - Còn lại (chạy từ mã nguồn, mở thẳng từ DMG, thư mục không ghi được): chỉ kiểm tra bản mới và mở trang tải.
const { app, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const crypto = require('crypto');
const log = require('./logger');

const REPO = 'phongabc334/app-you-track';
let state = { status: 'idle', current: app.getVersion() };
let send = () => {};
let auto = null;       // electron-updater (Windows và bản .deb đã đóng gói)
let onQuitForInstall = () => {};

// electron-builder ghi file package-type vào bản .deb; thiếu nó electron-updater sẽ coi là AppImage
const isDeb = () => { try { return process.platform === 'linux' && fs.readFileSync(path.join(process.resourcesPath, 'package-type'), 'utf8').trim() === 'deb'; } catch { return false; } };
const canAuto = () => app.isPackaged && (process.platform === 'win32' || isDeb());
const API = process.env.YTD_UPDATE_API || `https://api.github.com/repos/${REPO}/releases/latest`; // biến môi trường chỉ để kiểm thử
const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { maxBuffer: 1 << 20 }, (e, out, err) => (e ? no(new Error((err || e.message).trim())) : ok(out.trim()))));

// ---------- macOS ----------
const macApp = () => path.resolve(process.execPath, '../../..'); // .../YouTrack Desktop.app/Contents/MacOS/YouTrack Desktop
const macDir = () => path.join(app.getPath('userData'), 'updates');
let mac = null; // { version, app } bản đã tải và giải nén xong
let installing = false;
function canMac() {
  if (process.platform !== 'darwin' || !app.isPackaged) return false;
  const a = macApp();
  if (!a.endsWith('.app') || a.startsWith('/Volumes/') || a.includes('/AppTranslocation/')) return false; // đang mở từ DMG / bị macOS cách ly
  try { fs.accessSync(path.dirname(a), fs.constants.W_OK); fs.accessSync(a, fs.constants.W_OK); return true; } catch { return false; }
}
async function macDownload(rel, asset) {
  const version = rel.tag_name.replace(/^v/, '');
  if (mac?.version === version) return set({ status: 'ready', version });
  const dir = macDir(), zip = path.join(dir, asset.name), out = path.join(dir, 'v' + version);
  await run('rm', ['-rf', dir]); // bản tải dở/cũ (dùng rm: fs của Electron coi app.asar bên trong là thư mục ảo)
  fs.mkdirSync(dir, { recursive: true });
  set({ status: 'downloading', version, percent: 0 });
  const res = await fetch(asset.browser_download_url, { signal: AbortSignal.timeout(30 * 60e3) });
  if (!res.ok) throw new Error('GitHub ' + res.status);
  const total = asset.size || Number(res.headers.get('content-length')) || 0;
  let got = 0, shown = 0;
  const fd = fs.openSync(zip, 'w');
  try {
    for await (const b of res.body) { // ghi đồng bộ, đúng vị trí (ghi bất đồng bộ trong Electron từng làm lệch dữ liệu)
      for (let off = 0; off < b.length;) off += fs.writeSync(fd, b, off, b.length - off, got + off);
      got += b.length;
      const pc = total ? Math.floor(got * 100 / total) : 0;
      if (pc >= shown + 5) { shown = pc; set({ status: 'downloading', version, percent: pc }); }
    }
  } finally { fs.closeSync(fd); }
  if (total && (got !== total || fs.statSync(zip).size !== total)) throw new Error(`tải thiếu (${got}/${total} byte)`);
  if (asset.digest?.startsWith('sha256:')) { // kiểm tra trên chính file đã ghi xuống đĩa
    const hash = crypto.createHash('sha256');
    for await (const b of fs.createReadStream(zip)) hash.update(b);
    if (asset.digest.slice(7) !== hash.digest('hex')) throw new Error('mã kiểm tra sha256 không khớp');
  }
  await run('ditto', ['-x', '-k', zip, out]);
  const name = fs.readdirSync(out).find(f => f.endsWith('.app'));
  if (!name) throw new Error('file zip không có ứng dụng');
  const plist = path.join(out, name, 'Contents', 'Info.plist');
  const [id, ver] = await Promise.all(['CFBundleIdentifier', 'CFBundleShortVersionString'].map(k => run('plutil', ['-extract', k, 'raw', plist])));
  const mine = await run('plutil', ['-extract', 'CFBundleIdentifier', 'raw', path.join(macApp(), 'Contents', 'Info.plist')]);
  if (id !== mine || ver !== version) throw new Error(`bản tải về không đúng (${id} ${ver})`);
  await run('xattr', ['-dr', 'com.apple.quarantine', path.join(out, name)]).catch(() => {});
  fs.rmSync(zip, { force: true });
  mac = { version, app: path.join(out, name) };
  log.info('update', 'Đã tải và giải nén bản ' + version, mac);
  set({ status: 'ready', version });
}
// Thay app bằng một script chạy sau khi app thoát hẳn; lỗi giữa chừng thì trả bản cũ về chỗ cũ.
function macInstall(relaunch) {
  if (!mac || installing) return false;
  installing = true;
  const script = path.join(macDir(), 'install.sh'), logFile = path.join(macDir(), 'install.log');
  fs.writeFileSync(script, `#!/bin/sh
PID="$1"; OLD="$2"; NEW="$3"; RELAUNCH="$4"; BAK="$OLD.old-$$"; shift 4
i=0; while kill -0 "$PID" 2>/dev/null && [ $i -lt 300 ]; do sleep 0.2; i=$((i+1)); done
if mv "$OLD" "$BAK"; then
  if mv "$NEW" "$OLD"; then rm -rf "$BAK" "$(dirname "$0")"; else mv "$BAK" "$OLD"; echo "lỗi khi đặt bản mới, đã trả bản cũ"; fi
else echo "không di chuyển được bản cũ"; fi
if [ "$RELAUNCH" = 1 ]; then if [ $# -gt 0 ]; then open -n "$OLD" --args "$@"; else open -n "$OLD"; fi; fi
`);
  const out = fs.openSync(logFile, 'w');
  spawn('/bin/sh', [script, String(process.pid), macApp(), mac.app, relaunch ? '1' : '0', ...process.argv.slice(1).filter(a => !a.startsWith('-psn_'))], { detached: true, stdio: ['ignore', out, out] }).unref(); // mở lại với cùng tham số, như app.relaunch()
  log.info('update', 'Cài bản ' + mac.version + (relaunch ? ' và mở lại' : ' khi thoát'));
  return true;
}
const cmp = (a, b) => { // so sánh phiên bản dạng 1.2.3
  const x = String(a).replace(/^v/, '').split('.').map(Number), y = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1;
  return 0;
};

function set(patch) {
  if (patch.version && remote && !remote.some(x => x.version === patch.version)) remote = null; // vừa có bản mới: tải lại danh sách ghi chú
  state = { current: app.getVersion(), ...patch };
  log.info('update', 'Trạng thái: ' + state.status, state);
  send(state);
}

async function checkViaApi() {
  const res = await fetch(API, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('GitHub ' + res.status);
  const r = await res.json();
  if (cmp(r.tag_name, app.getVersion()) <= 0) return set({ status: 'uptodate' });
  if (canMac()) {
    const zip = (r.assets || []).find(a => a.name.endsWith(`-${process.arch}.zip`));
    if (zip) {
      try { return await macDownload(r, zip); } catch (e) { log.error('update', 'Tự tải bản mới lỗi, chuyển sang tải tay: ' + e.message); }
    }
  }
  const want = process.platform === 'darwin' ? (process.arch === 'arm64' ? /arm64\.dmg$/ : /x64\.dmg$/) : process.platform === 'linux' ? /\.deb$/ : /\.exe$/;
  const asset = (r.assets || []).find(a => want.test(a.name));
  set({ status: 'available', manual: true, version: r.tag_name.replace(/^v/, ''), url: asset?.browser_download_url || r.html_url, page: r.html_url });
}

// "Có gì mới" của các phiên bản, mới nhất đứng đầu: CHANGELOG.md đi kèm app (xem được cả khi mất mạng),
// bổ sung bằng ghi chú Release trên GitHub để có cả những bản mới hơn bản đang dùng.
function localHistory() {
  try {
    return fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8').replace(/\r/g, '').split(/^## /m).slice(1)
      .map(part => ({ version: part.split('\n')[0].trim(), text: part.slice(part.indexOf('\n') + 1).trim() }))
      .filter(x => /^\d+\.\d+\.\d+$/.test(x.version) && x.text);
  } catch { return []; }
}
let remote = null; // chỉ nhớ khi tải được; lỗi mạng thì lần sau thử lại
async function remoteHistory() {
  if (remote) return remote;
  try {
    const url = process.env.YTD_UPDATE_API || `https://api.github.com/repos/${REPO}/releases?per_page=100`;
    const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('GitHub ' + res.status);
    remote = [await res.json()].flat().filter(r => !r.draft && !r.prerelease).map(r => {
      const body = String(r.body || '').replace(/\r/g, '');
      return { version: String(r.tag_name).replace(/^v/, ''), text: (body.split(/^## Có gì mới\n/m)[1] || '').split(/^## /m)[0].trim() };
    }).filter(x => x.text);
    return remote;
  } catch (e) { log.warn('update', 'Không lấy được ghi chú các phiên bản: ' + e.message); return []; }
}
async function history() {
  const all = new Map(localHistory().map(x => [x.version, x.text]));
  for (const x of await remoteHistory()) all.set(x.version, x.text);
  return [...all].map(([version, text]) => ({ version, text })).sort((a, b) => cmp(b.version, a.version));
}

let inflight = null;
function check(opts) { // mỗi lúc chỉ một lượt kiểm tra/tải (hai lượt cùng ghi một file zip sẽ làm hỏng nhau)
  if (!inflight) inflight = doCheck(opts).finally(() => { inflight = null; });
  return inflight;
}
async function doCheck({ silent = false } = {}) {
  try {
    set({ status: 'checking' });
    if (auto) await auto.checkForUpdates();
    else await checkViaApi();
  } catch (e) {
    log.error('update', 'Kiểm tra cập nhật lỗi: ' + e.message);
    if (mac) return set({ status: 'ready', version: mac.version }); // đã có bản tải sẵn thì vẫn cho cài
    set(silent ? { status: 'idle' } : { status: 'error', error: e.message, page: `https://github.com/${REPO}/releases/latest` });
  }
}

function init({ sendState, beforeInstall, getCfg }) {
  send = sendState;
  onQuitForInstall = beforeInstall;
  if (canAuto()) {
    auto = require('electron-updater').autoUpdater;
    auto.autoDownload = true;
    auto.autoInstallOnAppQuit = !isDeb(); // .deb cần mật khẩu quản trị: chỉ cài khi người dùng bấm nút, không bật hộp mật khẩu lúc thoát
    auto.logger = { info: m => log.info('updater', String(m)), warn: m => log.warn('updater', String(m)), error: m => log.error('updater', String(m)), debug: () => {} };
    auto.on('update-available', i => set({ status: 'downloading', version: i.version, percent: 0 }));
    auto.on('update-not-available', () => set({ status: 'uptodate' }));
    auto.on('download-progress', p => set({ status: 'downloading', version: state.version, percent: Math.round(p.percent) }));
    auto.on('update-downloaded', i => set({ status: 'ready', version: i.version }));
    auto.on('error', e => set({ status: 'error', error: e.message, page: `https://github.com/${REPO}/releases/latest` }));
  }
  if (canMac()) {
    run('rm', ['-rf', macDir()]).catch(() => {}); // dọn phần tải lần trước (đã cài hoặc bỏ dở)
    app.on('will-quit', () => { if (state.status === 'ready') macInstall(false); }); // thoát app thì cài luôn, lần mở sau là bản mới
  }
  const tick = () => getCfg().autoUpdate !== false && check({ silent: true });
  setTimeout(tick, 20e3);
  setInterval(tick, 4 * 3600e3);
}

module.exports = {
  init,
  check,
  history,
  getState: () => state,
  install() {
    if (state.status !== 'ready') return;
    if (auto && isDeb()) {
      // Người dùng có thể hủy hộp mật khẩu: không đánh dấu "đang thoát" trước (before-quit tự lo khi cài xong),
      // và cài lỗi thì giữ lại nút để bấm lại.
      const { version } = state;
      auto.quitAndInstall(false, true);
      if (state.status === 'error') set({ status: 'ready', version });
    }
    else if (auto) { onQuitForInstall(); auto.quitAndInstall(false, true); }
    else if (macInstall(true)) { onQuitForInstall(); app.quit(); }
  },
  openDownload() { if (state.url || state.page) shell.openExternal(state.url || state.page); },
  isAuto: () => !!auto || canMac(),
  needsPassword: () => !!auto && isDeb(),
};
