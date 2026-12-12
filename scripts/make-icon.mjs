// Draws the PCO program icon (red tile, white tower crane lifting a panel) and writes
// public/pco.ico (16–256 px, PNG-in-ICO) and public/pco.png (favicon). No dependencies.
// Run: node scripts/make-icon.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const N = 1024; // master canvas (supersampled)
const img = new Float32Array(N * N * 4);

const put = (x, y, c, a = 1) => {
  if (x < 0 || y < 0 || x >= N || y >= N) return;
  const i = (y * N + x) * 4, k = a * c[3];
  for (let j = 0; j < 3; j++) img[i + j] = img[i + j] * (1 - k) + c[j] * k;
  img[i + 3] = img[i + 3] + k * (1 - img[i + 3]);
};
const fill = (inside, color) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = typeof color === 'function' ? color(x, y) : color; if (inside(x + 0.5, y + 0.5)) put(x, y, c); } };
const rgb = (h, a = 1) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a];
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Rounded tile with a vertical red gradient
const R = 200, M = 40;
const inTile = (x, y) => {
  const cx = Math.min(Math.max(x, M + R), N - M - R), cy = Math.min(Math.max(y, M + R), N - M - R);
  return (x - cx) ** 2 + (y - cy) ** 2 <= R * R && x >= M && x <= N - M && y >= M && y <= N - M;
};
const top = rgb('#ef4444'), bot = rgb('#991b1b');
fill(inTile, (x, y) => lerp(top, bot, (y - M) / (N - 2 * M)));
// soft highlight on the upper half
fill((x, y) => inTile(x, y) && y < N * 0.45, [255, 255, 255, 0.07]);

const white = [255, 255, 255, 1];
const rect = (x0, y0, x1, y1, c = white) => fill((x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1, c);
const line = (x0, y0, x1, y1, w, c = white) => {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
  fill((x, y) => { const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2)); return (x - x0 - t * dx) ** 2 + (y - y0 - t * dy) ** 2 <= (w / 2) ** 2; }, c);
};

// Tower crane: mast with lattice, jib, counter-jib + weight, apex ties, cab, trolley, rope, hook, panel
const mx0 = 330, mx1 = 410, jibY = 300;
rect(mx0, jibY, mx1, 860);                          // mast outline (filled, then cut lattice)
const tile = (x, y) => lerp(top, bot, (y - M) / (N - 2 * M));
for (let y = jibY + 40; y < 840; y += 80) fill((x, yy) => x > mx0 + 14 && x < mx1 - 14 && yy > y && yy < y + 66, tile);
for (let y = jibY + 40; y < 840; y += 80) line(mx0 + 14, y, mx1 - 14, y + 66, 12);
rect(260, 860, 480, 900);                           // base
rect(150, jibY - 30, 860, jibY + 22);                // jib + counter-jib
rect(150, jibY + 22, 250, jibY + 110);               // counterweight
line(370, 150, 160, jibY - 30, 16);                  // tie to counter-jib
line(370, 150, 760, jibY - 30, 16);                  // tie to jib
rect(350, 140, 390, jibY - 30);                      // apex
rect(410, jibY + 22, 480, jibY + 90);                // cab
rect(660, jibY + 22, 720, jibY + 52);                // trolley
rect(686, jibY + 52, 694, 590);                      // rope
line(690, 590, 630, 640, 10); line(690, 590, 750, 640, 10); // slings
rect(600, 640, 780, 690, rgb('#fde68a'));            // precast panel
// hook block
rect(672, 570, 708, 598, rgb('#fde68a'));

// ---- downsample + PNG ----
function png(size) {
  const k = N / size, out = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    out[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < k; sy++) for (let sx = 0; sx < k; sx++) {
        const i = ((Math.floor(y * k + sy)) * N + Math.floor(x * k + sx)) * 4, a = img[i + 3];
        acc[0] += img[i] * a; acc[1] += img[i + 1] * a; acc[2] += img[i + 2] * a; acc[3] += a;
      }
      const o = y * (size * 4 + 1) + 1 + x * 4, a = acc[3] / (k * k);
      for (let j = 0; j < 3; j++) out[o + j] = acc[3] ? Math.round(acc[j] / acc[3]) : 0;
      out[o + 3] = Math.round(a * 255);
    }
  }
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(out, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const sizes = [256, 128, 64, 48, 32, 16];
const pngs = sizes.map(png);
const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let off = 6 + 16 * sizes.length;
const dir = sizes.map((s, i) => { const e = Buffer.alloc(16); e[0] = s >= 256 ? 0 : s; e[1] = s >= 256 ? 0 : s; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(pngs[i].length, 8); e.writeUInt32LE(off, 12); off += pngs[i].length; return e; });
mkdirSync('public', { recursive: true });
writeFileSync('public/pco.ico', Buffer.concat([head, ...dir, ...pngs]));
writeFileSync('public/pco.png', pngs[sizes.indexOf(256)]);
console.log('wrote public/pco.ico and public/pco.png');
