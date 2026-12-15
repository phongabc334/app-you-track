// Ghi log ra file trong thư mục dữ liệu của app để dò lỗi: thứ tự các bước, request/response tới YouTrack.
// Bật/tắt trong Cài đặt ("Ghi log chi tiết"). Lỗi luôn được ghi kể cả khi tắt; chi tiết chỉ ghi khi bật.
const fs = require('fs');
const path = require('path');

const KEEP_DAYS = 7, MAX_FILE = 20 * 1024 * 1024, MAX_STR = 2000;
let dir = null, enabled = false, seq = 0, capped = '';

const SECRET = /token|password|authorization|secret/i;

// Rút gọn dữ liệu để ghi log: giấu token, cắt chuỗi dài, không ghi nội dung file nhị phân.
function safe(v, depth = 0) {
  if (v == null || typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.length > MAX_STR ? v.slice(0, MAX_STR) + `…(+${v.length - MAX_STR} ký tự)` : v;
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return `<nhị phân ${v.byteLength} byte>`;
  if (v instanceof Error) return { error: v.message };
  if (depth > 5) return '<…>';
  if (Array.isArray(v)) return v.slice(0, 30).map(x => safe(x, depth + 1)).concat(v.length > 30 ? [`…(+${v.length - 30} phần tử)`] : []);
  if (typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = SECRET.test(k) ? '***' : safe(x, depth + 1);
    return o;
  }
  return String(v);
}

const file = () => path.join(dir, `app-${new Date().toLocaleDateString('sv-SE')}.log`);

function init(userDataDir, on) {
  dir = path.join(userDataDir, 'logs');
  fs.mkdirSync(dir, { recursive: true });
  enabled = !!on;
  try { // xóa log cũ hơn KEEP_DAYS ngày
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (Date.now() - fs.statSync(p).mtimeMs > KEEP_DAYS * 864e5) fs.unlinkSync(p);
    }
  } catch { /* bỏ qua */ }
  write('INFO', 'app', `Khởi động. Ghi log chi tiết: ${enabled ? 'BẬT' : 'tắt'}`, { version: process.versions.electron, platform: process.platform });
}

function write(level, tag, msg, data) {
  if (!dir) return;
  try {
    const f = file();
    if (capped === f) return;
    if (fs.existsSync(f) && fs.statSync(f).size > MAX_FILE) { capped = f; fs.appendFileSync(f, 'Log hôm nay đã đạt giới hạn 20MB, dừng ghi.\n'); return; }
    const t = new Date(), ts = `${t.toLocaleTimeString('sv-SE')}.${String(t.getMilliseconds()).padStart(3, '0')}`;
    const extra = data === undefined ? '' : ' ' + JSON.stringify(safe(data));
    fs.appendFileSync(f, `${t.toLocaleDateString('sv-SE')} ${ts} #${++seq} ${level.padEnd(5)} [${tag}] ${msg}${extra}\n`);
  } catch { /* không để lỗi ghi log làm hỏng app */ }
}

module.exports = {
  init,
  safe,
  setEnabled: on => { const was = enabled; enabled = !!on; if (was !== enabled) write('INFO', 'app', `Ghi log chi tiết: ${enabled ? 'BẬT' : 'tắt'}`); },
  isEnabled: () => enabled,
  info: (tag, msg, data) => { if (enabled) write('INFO', tag, msg, data); },
  warn: (tag, msg, data) => write('WARN', tag, msg, data),   // luôn ghi
  error: (tag, msg, data) => write('ERROR', tag, msg, data), // luôn ghi
  dir: () => dir,
  files: () => (dir ? fs.readdirSync(dir).filter(f => f.endsWith('.log')).sort() : []),
  size: () => module.exports.files().reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0),
  // gộp tất cả log (cũ → mới) thành một file để gửi đi kiểm tra
  exportTo(dest) {
    const head = `YouTrack Desktop — log xuất lúc ${new Date().toLocaleString('sv-SE')}\n${'='.repeat(60)}\n`;
    fs.writeFileSync(dest, head + module.exports.files().map(f => `\n===== ${f} =====\n` + fs.readFileSync(path.join(dir, f), 'utf8')).join(''));
  },
  clear() { for (const f of module.exports.files()) fs.unlinkSync(path.join(dir, f)); write('INFO', 'app', 'Đã xóa log cũ'); },
};
