// Sinh assets/icon.png (1024x1024, hình tròn xanh) không cần thư viện ngoài.
const zlib = require('zlib'), fs = require('fs'), path = require('path');
const N = 1024, K = 256 / N, raw = Buffer.alloc((N * 4 + 1) * N);
for (let y = 0; y < N; y++) {
  raw[y * (N * 4 + 1)] = 0;
  for (let x = 0; x < N; x++) {
    const X = x * K, Y = y * K, d = Math.hypot(X - 128 + .5 * K, Y - 128 + .5 * K), o = y * (N * 4 + 1) + 1 + x * 4;
    const inCircle = d < 124;
    const tick = Math.abs((X - 78) - (Y - 140)) < 14 && X > 70 && X < 112 && Y > 130 || Math.abs((X - 112) + (Y - 172)) < 14 && X >= 100 && X < 190 && Y < 180;
    const c = !inCircle ? [0, 0, 0, 0] : tick ? [255, 255, 255, 255] : [37, 99, 235, 255];
    raw.set(c, o);
  }
}
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
fs.writeFileSync(path.join(__dirname, '..', 'assets', 'icon.png'), png);
console.log('Đã tạo assets/icon.png');
