// One saved screen of an old program, as text. A file from an old computer, from Notepad, or the 4,000 bytes of the screen itself.
/** The tallest screen that our reader knows has 50 rows of 80. What is larger is refused, never cut. */
export const MOST = { bytes: 64 * 1024, rows: 50, cols: 80 };
/** `behind`: there was more behind the end mark of the text, and it is in the lines too. `old`: each letter is still one byte of the old computer, and nobody told us which table it is from. */
export type Screen = { lines: string[]; old: boolean; behind?: true } | { problem: 'notText' | 'noScreen' };

/** PNG, GIF, JPEG, BMP, PDF, a zip, a program. */
const OTHER = [[0x89, 0x50, 0x4e, 0x47], [0x47, 0x49, 0x46, 0x38], [0xff, 0xd8, 0xff], [0x42, 0x4d], [0x25, 0x50, 0x44, 0x46], [0x50, 0x4b, 3, 4], [0x4d, 0x5a]];
const starts = (b: Uint8Array, ...head: number[]) => head.every((n, i) => b[i] === n);
/** Each letter of an old computer as one sign. Which letter it is does not matter here: only plain ones are read. */
const plain = (b: Uint8Array) => Array.from(b, (n) => String.fromCharCode(n)).join('');

/** Letter, colour, letter, colour. With a line of 80 this is how the old computer itself holds its screen. All 256 signs are pictures there:
    sign 26 is an arrow and no end, and sign 10 is no new line. */
function memory(b: Uint8Array, letters: boolean): string[] | undefined {
  // BASIC's BSAVE puts 7 bytes in front.
  const cells = b[0] === 0xfd && b.length >= 4007 ? b.subarray(7, 4007) : b.length === 4000 || b.length === 4096 ? b.subarray(0, 4000) : undefined;
  if (!cells) return;
  const colours = new Map<number, number>();
  for (let i = 1; i < cells.length; i += 2) colours.set(cells[i]!, (colours.get(cells[i]!) ?? 0) + 1);
  // A real screen has a few colours. A file of another kind has many different signs in these places. When all of it can also be letters,
  // it is more likely a long text, so then one colour must hold half of the screen.
  if (colours.size > 16 || (letters && Math.max(...colours.values()) < 1000)) return;
  const signs = plain(cells.filter((_, i) => i % 2 === 0)).replace(/[\0-\x1f]/g, ' '); // eslint-disable-line no-control-regex
  return Array.from({ length: 25 }, (_, r) => signs.slice(r * 80, r * 80 + 80));
}

/** Without the blanks at its end. Not trimEnd: sign 160 is a letter on an old computer. */
function bare(text: string): string {
  let n = text.length;
  while (n && ' \t\r\n'.includes(text[n - 1]!)) n--;
  return text.slice(0, n);
}

/** A tab goes to the next column of eight, as on the old screen. Stops as soon as the line is too long. */
function line(text: string): string | undefined {
  let [out, col] = ['', 0];
  for (const c of bare(text.normalize())) {
    const n = c === '\t' ? 8 - (col % 8) : 1;
    col += n;
    if (col > MOST.cols) return;
    out += c === '\t' ? ' '.repeat(n) : c;
  }
  return out;
}

function asText(b: Uint8Array): Screen {
  let text: string;
  let old = false;
  if (starts(b, 0xff, 0xfe)) text = new TextDecoder('utf-16le').decode(b);
  else try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { text = plain(b); old = true; }
  // An old text file ends with sign 26, and a page with sign 12.
  const end = text.indexOf('\x1a');
  const behind = end >= 0 && /[^\0\s\x1a]/.test(text.slice(end)); // eslint-disable-line no-control-regex
  // What stands behind the mark is read too, as a line of its own, for an error can stand there.
  text = text.replaceAll('\x1a', behind ? '\n' : '').replaceAll('\f', '');
  const odd = text.match(/[\0-\x08\x0e-\x1f]/g)?.length ?? 0; // eslint-disable-line no-control-regex
  if (odd > text.length / 50) return { problem: 'notText' };
  const got = sized(bare(text).split(/\r\n|\r|\n/), old);
  return behind && !('problem' in got) ? { ...got, behind } : got;
}
function sized(all: string[], old: boolean): Screen {
  if (all.length > MOST.rows) return { problem: 'noScreen' };
  const lines = all.map(line);
  while (lines.length && lines.at(-1) === '') lines.pop();
  if (lines.includes(undefined) || !/\p{L}/u.test(lines.join(''))) return { problem: 'noScreen' };
  return { lines: lines as string[], old };
}

export function readScreen(b: Uint8Array): Screen {
  if (b.length > MOST.bytes || (OTHER.some((head) => starts(b, ...head)) && b.some((n) => n < 9))) return { problem: 'notText' };
  // Text first. Only what is no text, or what goes on behind its end mark, can be the bytes of the screen itself: there, sign 26 is an arrow.
  const text = asText(b);
  const cells = 'problem' in text || text.behind ? memory(b, !('problem' in text) || text.problem === 'noScreen') : undefined;
  return cells ? sized(cells, true) : text;
}
