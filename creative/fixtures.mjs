import { crc32, deflateSync } from 'node:zlib';

// Synthetic shapes generated in memory. No artwork or external codecs.
function uint32(value) {
  const out = Buffer.alloc(4);
  out.writeUInt32BE(value);
  return out;
}
function chunk(kind, data) {
  const block = Buffer.concat([Buffer.from(kind), data]);
  return Buffer.concat([uint32(data.length), block, uint32(crc32(block))]);
}
export function samplePng() {
  const width = 192, height = 144;
  const lines = Buffer.alloc((width * 3 + 1) * height, 255);
  for (let y = 0; y < height; y++) {
    const start = (width * 3 + 1) * y;
    lines[start] = 0;
    for (let x = 0; x < width; x++) {
      if (Math.hypot(x - 96, y - 86) < 40) lines.set([42, 141, 189], start + 1 + x * 3);
    }
  }
  const header = Buffer.concat([uint32(width), uint32(height), Buffer.of(8, 2, 0, 0, 0)]);
  return Buffer.concat([Buffer.of(137,80,78,71,13,10,26,10), chunk('IHDR', header),
    chunk('IDAT', deflateSync(lines)), chunk('IEND', Buffer.alloc(0))]);
}

export const y4mHeader = 'YUV4MPEG2 W64 H48 F12:1 Ip A1:1 C420jpeg\n';
export function sampleClip() {
  const pieces = [Buffer.from(y4mHeader)];
  for (let frame = 0; frame < 24; frame++) {
    const pixels = Buffer.alloc(64 * 48, 32);
    const y = Math.round(35 - 24 * Math.abs(Math.sin(frame * Math.PI / 12)));
    for (let r = -6; r <= 6; r++) {
      for (let c = -6; c <= 6; c++) {
        if (r * r + c * c <= 36) pixels[(y + r) * 64 + 9 + 2 * frame + c] = 218;
      }
    }
    pieces.push(Buffer.from('FRAME\n'), pixels, Buffer.alloc(64 * 48 / 2, 128));
  }
  return Buffer.concat(pieces);
}
