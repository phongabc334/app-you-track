// Nén ảnh xuống dưới một dung lượng cho trước: thử từ kích thước lớn + chất lượng cao, giảm dần cho tới khi vừa.
// Phần mã hoá ảnh (canvas) do bên gọi truyền vào nên logic này kiểm thử được ngoài trình duyệt.
(function (root) {
  const MAX_BYTES = 50 * 1024;
  const SIZES = [256, 192, 160, 128, 96, 64];
  const QUALITIES = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3];

  // encode(size, quality) -> Promise<{ bytes, dataUri }>. Trả về kết quả đầu tiên vừa giới hạn;
  // không có cái nào vừa thì trả về cái nhỏ nhất với ok = false.
  async function fit(encode, { maxBytes = MAX_BYTES, sizes = SIZES, qualities = QUALITIES } = {}) {
    let best = null;
    for (const size of sizes) {
      for (const quality of qualities) {
        const r = await encode(size, quality);
        const cur = { ...r, size, quality };
        if (!best || cur.bytes < best.bytes) best = cur;
        if (cur.bytes <= maxBytes) return { ...cur, ok: true };
      }
    }
    return { ...best, ok: false };
  }

  const api = { fit, MAX_BYTES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ImgFit = api;
})(typeof window !== 'undefined' ? window : globalThis);
