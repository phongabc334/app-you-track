// Kiểm thử logic nén ảnh dưới giới hạn (không cần trình duyệt): node scripts/e2e/unit-imgfit.js
const assert = require('assert');
const { fit, MAX_BYTES } = require('../../src/imgfit');
const ok = n => console.log('  ✓ ' + n);

(async () => {
  assert.strictEqual(MAX_BYTES, 50 * 1024); ok('giới hạn mặc định 50 KB');

  // ảnh "nhỏ sẵn": lần thử đầu đã vừa → dừng ngay, giữ kích thước và chất lượng cao nhất
  let calls = 0;
  let r = await fit(async () => { calls++; return { bytes: 1000, dataUri: 'x' }; });
  assert.deepStrictEqual([r.ok, r.size, r.quality, calls], [true, 256, 0.9, 1]); ok('ảnh nhỏ: giữ nguyên chất lượng cao nhất');

  // dung lượng ~ size² × quality: tìm cặp đầu tiên vừa, ưu tiên kích thước lớn
  const model = async (size, q) => ({ bytes: Math.round(size * size * q), dataUri: `${size}@${q}` });
  r = await fit(model, { maxBytes: 20000 });
  assert.ok(r.ok && r.bytes <= 20000); assert.strictEqual(r.size, 256); assert.strictEqual(r.quality, 0.3); ok('giảm chất lượng trước, giữ kích thước lớn nếu đủ');
  r = await fit(model, { maxBytes: 10000 });
  assert.ok(r.ok && r.bytes <= 10000); assert.strictEqual(r.size, 160); ok('chưa đủ thì mới giảm kích thước');
  r = await fit(model);
  assert.strictEqual(r.size, 256); assert.ok(r.bytes <= 50 * 1024); ok('với giới hạn 50 KB mặc định');

  // không thể vừa: trả về cái nhỏ nhất, ok=false
  r = await fit(async (size, q) => ({ bytes: 1e6 + size * q, dataUri: 'big' }), { maxBytes: 100 });
  assert.strictEqual(r.ok, false); assert.strictEqual(r.size, 64); ok('không nén nổi: báo ok=false kèm bản nhỏ nhất');
  console.log('✅ nén ảnh đạt');
})().catch(e => { console.error(e); process.exit(1); });
