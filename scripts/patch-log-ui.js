// Một lần: thêm phần Log vào Cài đặt (index.html + app.js).
const fs = require('fs');
const root = require('path').join(__dirname, '..', 'src', 'renderer');
let h = fs.readFileSync(root + '/index.html', 'utf8');
if (!h.includes('s-debuglog')) {
  h = h.replace('        <div class="actions">\n          <button type="button" id="s-test">', `        <h3>Nhật ký (log) để dò lỗi</h3>
        <label class="row"><input id="s-debuglog" type="checkbox"> Ghi log chi tiết: các bước thực hiện theo thứ tự, request/response gửi tới YouTrack (token được giấu). Bật khi cần dò lỗi, nhớ bấm Lưu.</label>
        <div class="actions">
          <button type="button" id="log-export">Tải log về…</button>
          <button type="button" id="log-open">Mở thư mục log</button>
          <button type="button" id="log-clear">Xóa log</button>
          <span id="log-info"></span>
        </div>
        <small>Log lưu tối đa 7 ngày, mỗi ngày một file (tối đa 20 MB). Lỗi luôn được ghi kể cả khi tắt ghi chi tiết. Nội dung log có thể chứa tiêu đề/mô tả task, hãy cân nhắc trước khi gửi cho người khác.</small>

        <div class="actions">
          <button type="button" id="s-test">`);
  fs.writeFileSync(root + '/index.html', h);
}
let a = fs.readFileSync(root + '/app.js', 'utf8');
if (!a.includes('refreshLogInfo')) {
  a = a.replace("  notifyBriefing: '#s-brief', notifyStale: '#s-stale',", "  notifyBriefing: '#s-brief', notifyStale: '#s-stale', debugLog: '#s-debuglog',");
  a += `
// ---------- Log ----------
async function refreshLogInfo() {
  try {
    const i = await api.logInfo();
    const size = i.bytes >= 1048576 ? (i.bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(i.bytes / 1024)) + ' KB';
    $('#log-info').textContent = i.files + ' file, ' + size + ' · đang ' + (i.enabled ? 'GHI CHI TIẾT' : 'chỉ ghi lỗi');
  } catch { /* chưa sẵn sàng */ }
}
$('#log-export').onclick = async () => {
  try { const p = await api.logExport(); $('#s-msg').textContent = p ? 'Đã lưu log: ' + p : ''; } catch (e) { $('#s-msg').textContent = 'Lỗi: ' + clean(e); }
};
$('#log-open').onclick = () => api.logOpen();
$('#log-clear').onclick = async () => { if (confirm('Xóa toàn bộ file log?')) { await api.logClear(); refreshLogInfo(); } };
$$('nav button').forEach(b => b.addEventListener('click', () => b.dataset.tab === 'settings' && refreshLogInfo()));
// lỗi JavaScript trong giao diện cũng ghi vào log
window.addEventListener('error', e => api.logClient('error', 'JS error: ' + e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
window.addEventListener('unhandledrejection', e => api.logClient('error', 'Promise lỗi: ' + (e.reason?.message || e.reason)));
`;
  fs.writeFileSync(root + '/app.js', a);
}
console.log('ok');
