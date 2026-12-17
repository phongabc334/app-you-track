// Kiểm thử dọn rác và chuyển thư mục dữ liệu (không cần Electron/mạng): node scripts/e2e/unit-housekeeping.js
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const hk = require('../../src/housekeeping');
const ok = (name) => console.log('  ✓ ' + name);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-hk-'));
const w = (p, s = 'x') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const tree = d => fs.existsSync(d) ? fs.readdirSync(d).sort() : null;

(async () => {
  // --- dung lượng theo nhóm ---
  const def = path.join(root, 'default');
  w(path.join(def, 'config.json'), 'c'.repeat(100));
  w(path.join(def, 'notifs.json'), 'n'.repeat(50));
  w(path.join(def, 'Cache', 'a'), 'a'.repeat(1000));
  w(path.join(def, 'GPUCache', 'b'), 'b'.repeat(500));
  w(path.join(def, 'logs', 'app-1.log'), 'l'.repeat(200));
  let u = hk.usage(def);
  assert.deepStrictEqual([u.data, u.cache, u.logs, u.total], [150, 1500, 200, 1850]); ok('usage chia đúng data / cache / logs');

  // --- log: theo hạn và theo dung lượng ---
  const now = Date.now(), day = 864e5, age = (f, d) => fs.utimesSync(f, new Date(now - d * day), new Date(now - d * day));
  const L = n => path.join(def, 'logs', n);
  w(L('old.log'), '1'.repeat(10)); age(L('old.log'), 9);
  w(L('mid.log'), '2'.repeat(300)); age(L('mid.log'), 3);
  w(L('new.log'), '3'.repeat(300)); age(L('new.log'), 1);
  hk.trimLogs(def, { keepDays: 7, maxTotal: 10 ** 9, now });
  assert.deepStrictEqual(tree(path.join(def, 'logs')), ['app-1.log', 'mid.log', 'new.log']); ok('xóa log quá hạn');
  hk.trimLogs(def, { keepDays: 7, maxTotal: 650, now }); // tổng 800 > 650: bỏ file cũ nhất cho tới khi đủ
  assert.deepStrictEqual(tree(path.join(def, 'logs')), ['app-1.log', 'new.log']); ok('vượt dung lượng thì xóa log cũ nhất trước');

  // --- sweep: chỉ xóa cache khi vượt giới hạn ---
  let cleared = 0;
  const clearCaches = async () => { cleared++; fs.rmSync(path.join(def, 'Cache'), { recursive: true, force: true }); };
  await hk.sweep(def, { cacheLimitMB: 1, clearCaches }); assert.strictEqual(cleared, 0); ok('cache dưới giới hạn: không đụng');
  w(path.join(def, 'Cache', 'big'), 'z'.repeat(2 * 1048576));
  const r = await hk.sweep(def, { cacheLimitMB: 1, clearCaches }); assert.strictEqual(cleared, 1); assert.ok(r.freedCache > 2 * 1048576 - 1); ok('cache vượt giới hạn: xóa');
  assert.ok(fs.existsSync(path.join(def, 'config.json'))); ok('không đụng cấu hình khi dọn');
  const c = await hk.cleanNow(def, { clearCaches }); assert.ok(c.usage.cache <= 500); ok('dọn ngay');

  // --- trimState ---
  const seen = hk.trimState({ assigned: ['A-1', 'A-1', 'A-2'], watch: { 'B-1': { state: 'x' } }, comments: { 'A-1': 1, 'Z-9': 2, 'B-1': 3 }, meta: { 'A-2': { state: 's' }, 'Z-9': {} } });
  assert.deepStrictEqual(seen, { assigned: ['A-1', 'A-2'], watch: { 'B-1': { state: 'x' } }, comments: { 'A-1': 1, 'B-1': 3 }, meta: { 'A-2': { state: 's' } } }); ok('trimState bỏ mốc của task không còn theo dõi, khử trùng');

  // --- chuyển thư mục ---
  w(path.join(def, 'Local Storage', 'leveldb', '000003.log'), 'ls');
  w(path.join(def, 'lockfile'), '');
  const target = path.join(root, 'moved');
  assert.strictEqual(hk.checkTarget(def, def, def), 'same');
  assert.strictEqual(hk.checkTarget(def, path.join(def, 'sub'), def), 'nested'); ok('từ chối chuyển vào chính nó');
  w(path.join(root, 'full', 'f.txt'));
  assert.strictEqual(hk.checkTarget(def, path.join(root, 'full'), def), 'notEmpty'); ok('từ chối thư mục đích không trống');
  assert.strictEqual(hk.targetFor(path.join(root, 'full')), path.join(root, 'full', 'YouTrackDesktopData')); ok('thư mục chọn không trống thì tạo thư mục con riêng');

  assert.strictEqual(hk.resolveDataDir(def), def); ok('chưa có yêu cầu: giữ thư mục mặc định');
  hk.requestMove(def, target);
  assert.strictEqual(hk.resolveDataDir(def), target); ok('chuyển sang thư mục mới');
  assert.deepStrictEqual(tree(target), ['Local Storage', 'config.json', 'logs', 'notifs.json'].sort()); ok('đích có đủ dữ liệu, không chép cache/lockfile');
  assert.strictEqual(fs.readFileSync(path.join(target, 'config.json'), 'utf8').length, 100); ok('nội dung file nguyên vẹn');
  assert.ok(!fs.existsSync(path.join(def, 'config.json')) && !fs.existsSync(path.join(def, 'logs'))); ok('bản cũ đã xóa sau khi chép đủ');
  assert.strictEqual(hk.resolveDataDir(def), target); ok('lần khởi động sau vẫn dùng thư mục mới');

  // chuyển tiếp sang chỗ khác, rồi về mặc định
  const target2 = path.join(root, 'moved2');
  hk.requestMove(def, target2);
  assert.strictEqual(hk.resolveDataDir(def), target2); assert.ok(fs.existsSync(path.join(target2, 'config.json'))); ok('chuyển tiếp lần hai');
  hk.requestMove(def, def);
  assert.strictEqual(hk.resolveDataDir(def), def); assert.ok(fs.existsSync(path.join(def, 'config.json'))); ok('về thư mục mặc định');
  assert.strictEqual(hk.readPointer(def).dir, undefined); ok('con trỏ không còn trỏ đi đâu');

  // thất bại: đích không trống → giữ chỗ cũ, ghi lỗi, không mất dữ liệu
  hk.requestMove(def, path.join(root, 'full'));
  assert.strictEqual(hk.resolveDataDir(def), def); assert.ok(fs.existsSync(path.join(def, 'config.json'))); assert.strictEqual(hk.readPointer(def).error, 'notEmpty'); ok('lỗi: giữ nguyên chỗ cũ và ghi lý do');

  // thư mục đã chuyển bị xóa mất → quay về mặc định thay vì crash
  fs.writeFileSync(path.join(def, 'location.json'), JSON.stringify({ dir: path.join(root, 'gone') }));
  assert.strictEqual(hk.resolveDataDir(def), def); ok('thư mục đã chuyển không còn: dùng lại mặc định');

  fs.rmSync(root, { recursive: true, force: true });
  console.log('✅ dọn rác và chuyển thư mục đạt');
})().catch(e => { console.error(e); try { fs.rmSync(root, { recursive: true, force: true }); } catch {} process.exit(1); });
