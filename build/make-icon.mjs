/**
 * Generates the app icon (build/icon.png 512px + build/icon.ico 16–256px) without external tools.
 * Design: a blue rounded square with two white blocks carrying the patent-style hard shadow,
 * joined by an elbow arrow — a block diagram in miniature.
 * Run: node build/make-icon.mjs   (same approach as markdown_editor's build/make-icon.mjs)
 */
import { writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { deflateSync } from 'zlib';

const here = dirname(fileURLToPath(import.meta.url));

// Shapes on a 100x100 canvas
const BLOCK_A = [15, 18, 50, 42];
const BLOCK_B = [48, 60, 86, 84];
const SHADOW = 3.5;
const ARROW = [
  // horizontal shaft out of block A, then down into block B
  [50, 28],
  [70, 28],
  [70, 49],
  [77, 49],
  [67, 59],
  [57, 49],
  [64, 49],
  [64, 34],
  [50, 34]
];

const inRect = (x, y, [x1, y1, x2, y2]) => x >= x1 && x <= x2 && y >= y1 && y <= y2;

function inPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inRoundedRect(x, y, r) {
  const min = 4;
  const max = 96;
  if (x < min || x > max || y < min || y > max) return false;
  const cx = Math.min(Math.max(x, min + r), max - r);
  const cy = Math.min(Math.max(y, min + r), max - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

const shift = ([x1, y1, x2, y2], d) => [x1 + d, y1 + d, x2 + d, y2 + d];

/** Colour of one sample point, or null outside the icon. */
function sample(x, y) {
  if (!inRoundedRect(x, y, 18)) return null;
  if (inRect(x, y, BLOCK_A) || inRect(x, y, BLOCK_B) || inPolygon(x, y, ARROW)) return [255, 255, 255];
  if (inRect(x, y, shift(BLOCK_A, SHADOW)) || inRect(x, y, shift(BLOCK_B, SHADOW))) return [12, 31, 74];
  // vertical gradient #2f6fde -> #1a43a8
  const t = y / 100;
  return [0x2f + (0x1a - 0x2f) * t, 0x6f + (0x43 - 0x6f) * t, 0xde + (0xa8 - 0xde) * t];
}

function render(size) {
  const px = Buffer.alloc(size * size * 4);
  const ss = 4; // supersampling per axis
  for (let py = 0; py < size; py++) {
    for (let pxl = 0; pxl < size; pxl++) {
      let n = 0;
      const acc = [0, 0, 0];
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = sample(((pxl + (sx + 0.5) / ss) / size) * 100, ((py + (sy + 0.5) / ss) / size) * 100);
          if (!c) continue;
          n++;
          acc[0] += c[0];
          acc[1] += c[1];
          acc[2] += c[2];
        }
      }
      const i = (py * size + pxl) * 4;
      if (n) {
        px[i] = Math.round(acc[0] / n);
        px[i + 1] = Math.round(acc[1] / n);
        px[i + 2] = Math.round(acc[2] / n);
      }
      px[i + 3] = Math.round((n / (ss * ss)) * 255);
    }
  }
  return px;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(size) {
  const rgba = render(size);
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function encodeIco(sizes) {
  const images = sizes.map((s) => ({ size: s, data: encodePng(s) }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // icon
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const img of images) {
    const e = Buffer.alloc(16);
    e[0] = img.size >= 256 ? 0 : img.size;
    e[1] = img.size >= 256 ? 0 : img.size;
    e.writeUInt16LE(1, 4); // planes
    e.writeUInt16LE(32, 6); // bpp
    e.writeUInt32LE(img.data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += img.data.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

writeFileSync(join(here, 'icon.png'), encodePng(512));
writeFileSync(join(here, 'icon.ico'), encodeIco([16, 24, 32, 48, 64, 128, 256]));
console.log('build/icon.png, build/icon.ico generated');
