// Xóa các task test do mình tạo: chỉ những mã truyền vào VÀ có tiêu đề bắt đầu bằng "[TEST app]".
const { app } = require('electron');
const store = require('../../src/store');
const { YouTrack } = require('../../src/youtrack');
const keys = process.argv.filter(a => /^[A-Z]+-\d+$/.test(a));
app.whenReady().then(async () => {
  const cfg = store.load(), c = new YouTrack({ baseUrl: cfg.baseUrl, token: store.getToken(cfg) });
  for (const key of keys) {
    const [t] = await c.queryTasks('issue id: ' + key).catch(() => []);
    if (!t) { console.log(key, 'không tồn tại'); continue; }
    if (!t.summary.startsWith('[TEST app]')) { console.log(key, 'KHÔNG phải task test, bỏ qua'); continue; }
    await c.req(`/issues/${t.id}`, { method: 'DELETE' });
    console.log('🗑 đã xóa', key, '-', t.summary);
  }
  app.quit();
});
