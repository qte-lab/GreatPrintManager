// Generates a minimalist black & white printer favicon for the web app:
// multi-size ICO plus PNGs for browsers and Apple touch icons. No external
// tooling required. Run with: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'public');
mkdirSync(outDir, { recursive: true });

// CRC32 table for PNG chunk checksums.
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++)
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

const BLACK = [17, 17, 17];
const WHITE = [255, 255, 255];

// Draws a clean monochrome printer mark on a black rounded square.
function makePng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const px = (x, y, col) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const p = y * (size * 4 + 1) + 1 + x * 4;
    raw[p] = col[0];
    raw[p + 1] = col[1];
    raw[p + 2] = col[2];
    raw[p + 3] = 255;
  };
  const rect = (x0, y0, x1, y1, col) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px(x, y, col);
  };
  // Background
  rect(0, 0, size, size, BLACK);
  const S = (f) => Math.floor(size * f);
  // Soft rounded-corner frame: keep it square-ish; printer mark centered.
  rect(S(0.20), S(0.36), S(0.80), S(0.74), WHITE); // printer body
  rect(S(0.34), S(0.16), S(0.66), S(0.42), WHITE); // paper input (top)
  rect(S(0.28), S(0.74), S(0.72), S(0.90), WHITE); // output tray
  rect(S(0.30), S(0.58), S(0.70), S(0.625), BLACK); // paper slot line
  rect(S(0.63), S(0.45), S(0.69), S(0.50), BLACK); // status indicator

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Wraps multiple PNGs inside one ICO container (Windows accepts PNG-in-ICO
// for every size on Vista+). Shipping 16/32/48/256 matters: the shell asks
// the icon for a specific size -- title bar 16px, taskbar 32px, Explorer
// 256px -- and an ICO that only carries a 256px image is frequently refused
// for small sizes, leaving a blank/default taskbar button.
function makeIco(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = icon
  header.writeUInt16LE(pngs.length, 4); // image count
  const entries = [];
  let offset = 6 + 16 * pngs.length;
  for (const { size, buf } of pngs) {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size; // 0 encodes 256
    e[1] = size >= 256 ? 0 : size;
    e[2] = 0; // palette count (0 = truecolor)
    e[3] = 0; // reserved
    e.writeUInt16LE(1, 4); // color planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32LE(buf.length, 8); // image size in bytes
    e.writeUInt32LE(offset, 12); // image offset
    entries.push(e);
    offset += buf.length;
  }
  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.buf)]);
}

writeFileSync(join(outDir, 'favicon-32.png'), makePng(32));
writeFileSync(join(outDir, 'favicon-512.png'), makePng(512));
writeFileSync(join(outDir, 'apple-touch-icon.png'), makePng(180));
// One ICO carrying 16/32/48/256, each rendered at its own size for crispness.
writeFileSync(
  join(outDir, 'favicon.ico'),
  makeIco([16, 32, 48, 256].map((s) => ({ size: s, buf: makePng(s) })))
);
console.log('favicons generated at', outDir);
