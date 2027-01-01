// What run.mjs and after.mjs both need: code page 860, the hash of a book, where two books differ, and the keys of an index.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

/** Table 860 from byte 80 on, as Python has it. */
const HIGH = 'ÇüéâãàÁçêÊèÍÔìÃÂÉÀÈôõòÚùÌÕÜ¢£Ù₧ÓáíóúñÑªº¿Ò¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';
assert.equal(HIGH.length, 128);
export const toByte = (c) => { const i = HIGH.indexOf(c); if (i >= 0) return 128 + i; assert(c.charCodeAt(0) < 128, c); return c.charCodeAt(0); };
export const toLetter = (b) => (b > 127 ? HIGH[b - 128] : b < 32 ? ' ' : String.fromCharCode(b));
export const hex = (b) => Buffer.from(b).toString('hex');

/** The same number as crates/check gives: each name and each file with its length in front. */
export function bookSha(files) {
  const h = createHash('sha256');
  for (const [name, bytes] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) for (const part of [Buffer.from(name), bytes]) { const n = Buffer.alloc(8); n.writeBigUInt64LE(BigInt(part.length)); h.update(n).update(part); }
  return h.digest('hex');
}
/** Where two files differ. Changes less than 8 bytes apart are told as one. */
export function ranges(a, b) {
  const found = [];
  for (let i = 0; i < b.length; i++) if (i >= a.length || a[i] !== b[i]) { if (found.length && i - found.at(-1)[1] < 8) found.at(-1)[1] = i + 1; else found.push([i, i + 1]); }
  return found.map(([x, y]) => [x, hex(b.subarray(x, y))]);
}
export function table(d) {
  const [start, size] = [d.readUInt16LE(8), d.readUInt16LE(10)];
  const columns = [];
  for (let at = 32, from = 1; d[at] !== 13; at += 32) { const name = d.subarray(at, at + 11).toString('latin1').replace(/\0.*$/s, ''); columns.push([name, from, d[at + 16]]); from += d[at + 16]; }
  return Array.from({ length: d.readUInt32LE(4) }, (_, i) => Object.fromEntries(columns.map(([n, f, l]) => [n, d.subarray(start + i * size + f, start + i * size + f + l)])));
}
/** All keys of the one index in the file, in its order, from the left page to the right. */
export function keysOf(d) {
  const inner = (at) => { const [kind, count] = [d.readUInt16LE(at), d.readUInt16LE(at + 2)]; return { kind, count }; };
  const leaf = (at, length) => {
    const { count } = inner(at);
    const [mask, , , bits, same, , size] = [d.readUInt32LE(at + 14), 0, 0, d[at + 20], d[at + 21], d[at + 22], d[at + 23]];
    let end = at + 512;
    let before = Buffer.alloc(0);
    return Array.from({ length: count }, (_, i) => {
      const item = d.readUIntLE(at + 24 + i * size, size);
      const row = item & mask;
      const rest = Math.floor(item / 2 ** bits);
      const [dup, trail] = [rest & d[at + 18], Math.floor(rest / 2 ** same) & d[at + 19]];
      const fresh = length - dup - trail;
      end -= fresh;
      before = Buffer.concat([before.subarray(0, dup), d.subarray(end, end + fresh)]);
      return { row, key: before };
    });
  };
  const all = (at, length) => {
    if (inner(at).kind & 2) return leaf(at, length);
    return Array.from({ length: inner(at).count }, (_, i) => d.readUInt32BE(at + 12 + i * (length + 8) + length + 4)).flatMap((next) => all(next, length));
  };
  const [tag] = leaf(d.readUInt32LE(0), d.readUInt16LE(12)); // the list of names has one name
  const words = d.subarray(tag.row + 512, tag.row + 1024).toString('latin1').split('\0')[0];
  return { rule: words, unique: !!(d[tag.row + 14] & 1), keys: all(d.readUInt32LE(tag.row), d.readUInt16LE(tag.row + 12)) };
}
