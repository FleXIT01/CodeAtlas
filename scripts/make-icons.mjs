// Generiert die PWA-Icons (icon-192.png, icon-512.png) – reines Node, ohne Abhängigkeiten.
// Motiv: Ring + Punkt (CodeAtlas-Logo) in Akzentblau auf dunklem Hintergrund.
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public');

const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}

function crc32(buf) {
  let c = ~0;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function makePng(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  let o = 0;
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.4;
  const ring = size * 0.085;
  const dot = size * 0.14;
  for (let y = 0; y < size; y += 1) {
    raw[o] = 0; // Filter: none
    o += 1;
    for (let x = 0; x < size; x += 1) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      let r = 13;
      let g = 17;
      let b = 23; // #0d1117
      if (Math.abs(d - R) <= ring / 2 || d <= dot) {
        r = 88;
        g = 166;
        b = 255; // #58a6ff
      }
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = 255;
      o += 4;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // Bit-Tiefe
  ihdr[9] = 6; // Farbtyp RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'icon-192.png'), makePng(192));
fs.writeFileSync(path.join(OUT, 'icon-512.png'), makePng(512));
console.log('Icons geschrieben: public/icon-192.png, public/icon-512.png');
