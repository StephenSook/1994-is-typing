// One saved screen of an old program, as text. A file from an old computer, from Notepad, or the 4,000 bytes of the screen itself.
export const MOST = { bytes: 64 * 1024, rows: 60, cols: 132 };
export type Screen = { lines: string[] } | { problem: 'notText' | 'noScreen' };

/** PNG, GIF, JPEG, BMP, PDF, a zip, a program. */
const OTHER = [[0x89, 0x50, 0x4e, 0x47], [0x47, 0x49, 0x46, 0x38], [0xff, 0xd8, 0xff], [0x42, 0x4d], [0x25, 0x50, 0x44, 0x46], [0x50, 0x4b, 3, 4], [0x4d, 0x5a]];
const starts = (b: Uint8Array, ...head: number[]) => head.every((n, i) => b[i] === n);
/** A letter of an old computer as one sign. Which letter it is does not matter here: only plain ones are read. */
const plain = (b: Uint8Array) => Array.from(b, (n) => String.fromCharCode(n)).join('');

/** Letter, colour, letter, colour. With a line of 80 this is how the old computer itself holds its screen. */
function memory(b: Uint8Array): Uint8Array | undefined {
  // BASIC's BSAVE puts 7 bytes in front.
  const cells = b[0] === 0xfd && b.length >= 4007 ? b.subarray(7, 4007) : b.length === 4000 || b.length === 4096 ? b.subarray(0, 4000) : undefined;
  if (!cells) return;
  const colours = new Set(cells.filter((_, i) => i % 2 === 1));
  // A real screen has a few colours. A text of the same length has many different signs in these places.
  return colours.size <= 16 ? cells.filter((_, i) => i % 2 === 0) : undefined;
}

export function readScreen(b: Uint8Array): Screen {
  if (b.length > MOST.bytes || (OTHER.some((head) => starts(b, ...head)) && b.some((n) => n < 9))) return { problem: 'notText' };
  const cells = memory(b);
  let text: string;
  if (cells) text = Array.from({ length: 25 }, (_, r) => plain(cells.subarray(r * 80, r * 80 + 80)).replace(/\0/g, ' ')).join('\n');
  else if (starts(b, 0xff, 0xfe)) text = new TextDecoder('utf-16le').decode(b);
  else {
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { text = plain(b); }
  }
  // An old text file ends with sign 26, and a page with sign 12.
  text = text.replace(/\x1a[\s\S]*$/, '').replace(/\f/g, ''); // eslint-disable-line no-control-regex
  const odd = cells ? 0 : text.match(/[\0-\x08\x0e-\x1f]/g)?.length ?? 0; // eslint-disable-line no-control-regex
  if (odd > text.length / 50) return { problem: 'notText' };
  const lines = text.split(/\r\n|\r|\n/).map((l) => l.replace(/\s+$/, ''));
  while (lines.length && !lines.at(-1)) lines.pop();
  if (!/\p{L}/u.test(lines.join('')) || lines.length > MOST.rows || lines.some((l) => l.length > MOST.cols)) return { problem: 'noScreen' };
  return { lines };
}
