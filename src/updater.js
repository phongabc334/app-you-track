// Tự cập nhật.
// - Windows (bản đã cài): electron-updater tải bản mới từ GitHub Releases ở nền, bấm "Khởi động lại để cập nhật" là xong.
// - macOS (app chưa ký số không tự cài được) và bản chạy từ mã nguồn: chỉ kiểm tra bản mới và mở trang tải.
const { app, shell } = require('electron');
const log = require('./logger');

const REPO = 'phongabc334/app-you-track';
let state = { status: 'idle', current: app.getVersion() };
let send = () => {};
let auto = null;       // electron-updater (chỉ Windows, bản đã đóng gói)
let onQuitForInstall = () => {};

const canAuto = () => process.platform === 'win32' && app.isPackaged;
const cmp = (a, b) => { // so sánh phiên bản dạng 1.2.3
  const x = String(a).replace(/^v/, '').split('.').map(Number), y = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1;
  return 0;
};

function set(patch) {
  state = { current: app.getVersion(), ...patch };
  log.info('update', 'Trạng thái: ' + state.status, state);
  send(state);
}

async function checkViaApi() {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('GitHub ' + res.status);
  const r = await res.json();
  if (cmp(r.tag_name, app.getVersion()) <= 0) return set({ status: 'uptodate' });
  const want = process.platform === 'darwin' ? (process.arch === 'arm64' ? /arm64\.dmg$/ : /x64\.dmg$/) : /\.exe$/;
  const asset = (r.assets || []).find(a => want.test(a.name));
  set({ status: 'available', manual: true, version: r.tag_name.replace(/^v/, ''), url: asset?.browser_download_url || r.html_url, page: r.html_url });
}

async function check({ silent = false } = {}) {
  try {
    set({ status: 'checking' });
    if (auto) await auto.checkForUpdates();
    else await checkViaApi();
  } catch (e) {
    log.error('update', 'Kiểm tra cập nhật lỗi: ' + e.message);
    set(silent ? { status: 'idle' } : { status: 'error', error: e.message });
  }
}

function init({ sendState, beforeInstall, getCfg }) {
  send = sendState;
  onQuitForInstall = beforeInstall;
  if (canAuto()) {
    auto = require('electron-updater').autoUpdater;
    auto.autoDownload = true;
    auto.autoInstallOnAppQuit = true;
    auto.logger = { info: m => log.info('updater', String(m)), warn: m => log.warn('updater', String(m)), error: m => log.error('updater', String(m)), debug: () => {} };
    auto.on('update-available', i => set({ status: 'downloading', version: i.version, percent: 0 }));
    auto.on('update-not-available', () => set({ status: 'uptodate' }));
    auto.on('download-progress', p => set({ status: 'downloading', version: state.version, percent: Math.round(p.percent) }));
    auto.on('update-downloaded', i => set({ status: 'ready', version: i.version }));
    auto.on('error', e => set({ status: 'error', error: e.message, page: `https://github.com/${REPO}/releases/latest` }));
  }
  const tick = () => getCfg().autoUpdate !== false && check({ silent: true });
  setTimeout(tick, 20e3);
  setInterval(tick, 4 * 3600e3);
}

module.exports = {
  init,
  check,
  getState: () => state,
  install() { if (auto && state.status === 'ready') { onQuitForInstall(); auto.quitAndInstall(false, true); } },
  openDownload() { if (state.url || state.page) shell.openExternal(state.url || state.page); },
  isAuto: () => !!auto,
};
