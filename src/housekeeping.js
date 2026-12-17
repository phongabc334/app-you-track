// Dọn rác để dữ liệu của app không phình to + chuyển thư mục dữ liệu sang chỗ khác.
// Logic thuần dựa trên fs (không phụ thuộc Electron) để kiểm thử được; phần gọi Electron nằm ở main.js.
const fs = require('fs');
const path = require('path');

const LOG_KEEP_DAYS = 7, LOG_MAX_TOTAL = 100 * 1024 * 1024; // log: tối đa 7 ngày và 100 MB cho cả thư mục
const POINTER = 'location.json'; // luôn nằm ở thư mục mặc định, chỉ chỗ dữ liệu đang ở đâu
// Cache của Chromium: xóa được, app tự tạo lại
const CACHE_DIRS = ['Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'Shared Dictionary', 'blob_storage'];
const SKIP_ON_MOVE = new Set([...CACHE_DIRS, 'lockfile', 'SingletonLock', 'SingletonCookie', 'SingletonSocket', POINTER]);

function sizeOf(p) {
  let st;
  try { st = fs.lstatSync(p); } catch { return 0; }
  if (!st.isDirectory()) return st.size;
  let n = 0;
  try { for (const f of fs.readdirSync(p)) n += sizeOf(path.join(p, f)); } catch { /* bỏ qua */ }
  return n;
}

// Dung lượng theo nhóm: data (cấu hình, lịch sử thông báo…), logs, cache (xóa được)
function usage(dir) {
  const cache = CACHE_DIRS.reduce((n, d) => n + sizeOf(path.join(dir, d)), 0);
  const logs = sizeOf(path.join(dir, 'logs'));
  const total = sizeOf(dir);
  return { total, cache, logs, data: Math.max(0, total - cache - logs) };
}

// Xóa log quá hạn, rồi xóa log cũ nhất cho tới khi tổng dưới giới hạn. Trả về số byte đã giải phóng.
function trimLogs(dir, { keepDays = LOG_KEEP_DAYS, maxTotal = LOG_MAX_TOTAL, now = Date.now() } = {}) {
  const ld = path.join(dir, 'logs');
  let freed = 0, files;
  try { files = fs.readdirSync(ld).map(f => { const p = path.join(ld, f), s = fs.statSync(p); return { p, size: s.size, at: s.mtimeMs }; }); } catch { return 0; }
  files.sort((a, b) => a.at - b.at);
  let total = files.reduce((n, f) => n + f.size, 0);
  for (const f of files) {
    if (now - f.at > keepDays * 864e5 || total > maxTotal) {
      try { fs.unlinkSync(f.p); freed += f.size; total -= f.size; } catch { /* đang bị khóa: bỏ qua */ }
    }
  }
  return freed;
}

// Thu gọn dữ liệu trạng thái để file không lớn dần theo thời gian: bỏ mốc của task đã không còn theo dõi
function trimState(seen) {
  if (!seen || typeof seen !== 'object') return seen;
  const live = new Set([...(seen.assigned || []), ...Object.keys(seen.watch || {})]);
  const keep = o => (o ? Object.fromEntries(Object.entries(o).filter(([k]) => live.has(k))) : o);
  return { ...seen, assigned: [...new Set(seen.assigned || [])], comments: keep(seen.comments), meta: keep(seen.meta) };
}

// Dọn tự động: log (theo hạn + dung lượng), và cache Chromium khi vượt giới hạn.
// clearCaches là hàm của Electron (session.clearCache + clearCodeCaches), truyền vào để module này không phụ thuộc Electron.
async function sweep(dir, { cacheLimitMB = 150, clearCaches } = {}) {
  const freedLogs = trimLogs(dir);
  let freedCache = 0;
  const before = usage(dir).cache;
  if (clearCaches && before > cacheLimitMB * 1048576) {
    await clearCaches();
    freedCache = Math.max(0, before - usage(dir).cache);
  }
  return { freedLogs, freedCache, usage: usage(dir) };
}

// Dọn ngay theo yêu cầu: xóa cache, và log cũ theo hạn thông thường (không xóa log đang dùng)
async function cleanNow(dir, { clearCaches } = {}) {
  const before = usage(dir);
  const freedLogs = trimLogs(dir);
  if (clearCaches) await clearCaches();
  const after = usage(dir);
  return { freed: Math.max(0, before.total - after.total), freedLogs, usage: after };
}

// ---------- Thư mục dữ liệu ----------
function readPointer(defaultDir) {
  try { return JSON.parse(fs.readFileSync(path.join(defaultDir, POINTER), 'utf8')); } catch { return {}; }
}
function writePointer(defaultDir, p) {
  fs.mkdirSync(defaultDir, { recursive: true });
  fs.writeFileSync(path.join(defaultDir, POINTER), JSON.stringify(p));
}

const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const inside = (child, parent) => { const r = path.relative(path.resolve(parent), path.resolve(child)); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };

// Chọn thư mục đích từ thư mục người dùng chọn: nếu thư mục đó đang trống thì dùng luôn, không thì tạo thư mục con riêng
function targetFor(picked) {
  let empty = true;
  try { empty = fs.readdirSync(picked).length === 0; } catch { /* chưa tồn tại */ }
  return empty ? picked : path.join(picked, 'YouTrackDesktopData');
}

// Kiểm tra trước khi chuyển; trả về chuỗi mã lỗi (để giao diện dịch) hoặc null
function checkTarget(cur, target, defaultDir) {
  if (!path.isAbsolute(target)) return 'notAbsolute';
  if (same(cur, target)) return 'same';
  if (inside(target, cur) || inside(cur, target)) return 'nested';
  try {
    fs.mkdirSync(target, { recursive: true });
    if (!(defaultDir && same(target, defaultDir)) && fs.readdirSync(target).length) return 'notEmpty'; // quay về thư mục mặc định thì cho phép (chỉ có file con trỏ + cache)
    const t = path.join(target, '.write-test');
    fs.writeFileSync(t, '1'); fs.unlinkSync(t);
  } catch { return 'notWritable'; }
  return null;
}

// Chạy khi khởi động, TRƯỚC khi Electron mở thư mục dữ liệu (lúc này không file nào bị khóa).
// Nếu có yêu cầu chuyển (pending): chép dữ liệu sang đích, kiểm tra đủ, rồi mới trỏ sang đích và xóa bản cũ.
// Lỗi giữa chừng thì giữ nguyên chỗ cũ và ghi lỗi để giao diện báo. Trả về thư mục dữ liệu cần dùng.
function resolveDataDir(defaultDir) {
  const p = readPointer(defaultDir);
  const cur = p.dir && fs.existsSync(p.dir) ? p.dir : defaultDir;
  if (!p.pending) return cur;
  const target = p.pending;
  const next = { dir: cur === defaultDir ? undefined : cur };
  try {
    const bad = checkTarget(cur, target, defaultDir);
    if (bad) throw new Error(bad);
    const moved = [];
    for (const name of fs.readdirSync(cur)) {
      if (SKIP_ON_MOVE.has(name)) continue;
      fs.cpSync(path.join(cur, name), path.join(target, name), { recursive: true });
      moved.push(name);
    }
    for (const name of moved) if (sizeOf(path.join(cur, name)) !== sizeOf(path.join(target, name))) throw new Error('verify:' + name);
    writePointer(defaultDir, { dir: same(target, defaultDir) ? undefined : target, movedAt: Date.now(), from: cur });
    for (const name of moved) { try { fs.rmSync(path.join(cur, name), { recursive: true, force: true }); } catch { /* file khóa: để lại */ } }
    return same(target, defaultDir) ? defaultDir : target;
  } catch (e) {
    writePointer(defaultDir, { ...next, error: e.message, errorAt: Date.now(), failedTarget: target });
    return cur;
  }
}

function requestMove(defaultDir, target) {
  const p = readPointer(defaultDir);
  writePointer(defaultDir, { dir: p.dir, pending: target });
}

module.exports = { usage, sweep, cleanNow, trimLogs, trimState, sizeOf, resolveDataDir, requestMove, readPointer, writePointer, targetFor, checkTarget, LOG_KEEP_DAYS, LOG_MAX_TOTAL, CACHE_DIRS };
