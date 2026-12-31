// Only the test needs this: it draws the picture of the proof page again and compares every dot.
// Draws a text screen as a small PNG, with the old program's own letters and its own 16 colours.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { COLOURS } from '../../src/look/crt/paint.ts';
import type { Picture } from '../../src/proof/save.ts';
import { HIGH, WIDE } from '../../src/proof/size.ts';

const LINE = WIDE / 2 + 1; // two dots in each byte, after one byte that says "no filter"
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

/** The dots of the picture, line by line, as a PNG keeps them before it packs them. */
export function dots({ cells, colours }: Picture): Buffer {
  const sheet = JSON.parse(readFileSync(join(import.meta.dirname, 'spleen-cp860.json'), 'utf8')) as Record<'16x32', string>;
  const letters = Buffer.from(sheet['16x32'], 'base64');
  const out = Buffer.alloc(LINE * HIGH);
  for (let y = 0; y < HIGH; y++) {
    for (let x = 0; x < WIDE; x++) {
      const cell = (y >> 5) * 80 + (x >> 4);
      const byte = letters[cells[cell]! * 64 + (y & 31) * 2 + ((x & 15) >> 3)]!;
      const colour = byte & (0x80 >> (x & 7)) ? colours[cell]! & 15 : (colours[cell]! >> 4) & 7;
      out[y * LINE + 1 + (x >> 1)]! |= x & 1 ? colour : colour << 4;
    }
  }
  return out;
}

const part = (name: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(name, 'latin1'), data]);
  const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  size.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, sum]);
};

export function png(picture: Picture): Buffer {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(WIDE, 0);
  head.writeUInt32BE(HIGH, 4);
  head.set([4, 3, 0, 0, 0], 8); // 4 bits a dot, colours from the list
  return Buffer.concat([PNG, part('IHDR', head), part('PLTE', Buffer.from(COLOURS.join('').replaceAll('#', ''), 'hex')), part('IDAT', deflateSync(dots(picture), { level: 9 })), part('IEND', Buffer.alloc(0))]);
}

/** The dots of a picture made by `png`. */
export function dotsOf(file: Buffer): Buffer {
  const at = file.indexOf('IDAT', 0, 'latin1');
  return inflateSync(file.subarray(at + 4, at + 4 + file.readUInt32BE(at - 4)));
}
