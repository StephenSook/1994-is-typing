// The start-up doctor. It looks for known troubles in the bytes of a program's folder. It never runs anything, and it says only what it saw.
import type { Finding } from '../extras/fit/verdict';
import type { Files, Frame, Rules } from '../learn/rules';

/** What the old computer has for programs: 640 KB without our own printer helper. */
export const TOP = 640 * 1024 - 16_880;
/** The most that a program of ours asks for at its start: POS.EXE of the cash register. The test works it out again from the file. */
export const RUN = 511_050;
const kb = (bytes: number) => Math.ceil(bytes / 1024);

const latin = new TextDecoder('latin1');
const base = (path: string) => path.split(/[\\/]/).at(-1)!.toUpperCase();
const PROGRAM = /\.(EXE|COM|OVL|OVR)$/;
/** Names of the makers of such keys, as they write them, and plain words for them. */
const KEY = /(?<![A-Za-z])(HASP|HARDLOCK|Hardlock|SENTINEL|SuperPro|SUPERPRO|DESkey|KEYLOK|[Dd]ongle|DONGLE|[Hh]ardware [Kk]ey|HARDWARE KEY)(?![A-Za-z])/;
const KEY_FILE = /^(HASP|HARDLOCK|SENTINEL|KEYLOK)/;
/** The start of the unit CRT of Turbo Pascal 7: not ax, not dx, mov cx 55, div cx. On a fast computer the result has no room, and that is error 200. */
const CRT = '\xf7\xd0\xf7\xd2\xb9\x37\x00\xf7\xf1';
const EXTENDER = /DOS\/4GW?|DOS\/16M|DPMI16BI|PMODE\/W|CWSDPMI|Phar Lap/;
const SERIAL = /(?<![A-Za-z0-9.])COM[1-4](?![A-Za-z0-9])/;
const PRINTER = /^(DOSPRN|PRN2FILE|PRINTFIL|LPT2FILE)/;
/** A line of a start file that sends something to the printer itself. */
const PRINTS = /^\s*@?\s*(PRINT\s|(COPY|TYPE|ECHO)\b.*(>|\s)\s*(PRN|LPT[1-3])\b)/im;

interface Program { name: string; text: string; kind: 'dos' | 'windows' | 'above' | 'broken'; needs: number; packed: boolean }

/** What the head of a program file says about it. */
function program(name: string, b: Uint8Array): Program {
  const text = latin.decode(b);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const it: Program = { name, text, kind: 'dos', needs: b.length + 256, packed: false };
  if (!/^(MZ|ZM)/.test(text)) {
    // A .COM has no head. It is loaded as it is, in one piece of 64 KB, and a text is not a program.
    if (!name.endsWith('.COM') || !b.length || b.length > 0xff00 || b.every((n) => (n >= 32 && n < 127) || n === 9 || n === 10 || n === 13 || n === 26)) it.kind = 'broken';
    return it;
  }
  if (b.length < 28) { it.kind = 'broken'; return it; }
  const [last, pages, head, least] = [v.getUint16(2, true), v.getUint16(4, true), v.getUint16(8, true) * 16, v.getUint16(10, true) * 16];
  const whole = pages * 512 - (last ? 512 - last : 0);
  // Where its first step stands, counted round in 1 MB as the old computer does.
  const start = head + ((v.getUint16(22, true) * 16 + v.getUint16(20, true)) & 0xfffff);
  if (!pages || last >= 512 || head < 28 || whole > b.length || start >= whole) { it.kind = 'broken'; return it; }
  it.needs = whole - head + least + 256;
  it.packed = /^(LZ09|LZ91)/.test(text.slice(28, 32)) || /PKLITE|UPX!/.test(text.slice(0, 1024));
  // A new kind of program has a small DOS part in front that only says "not in DOS".
  const next = b.length >= 64 && v.getUint16(24, true) >= 0x40 ? v.getUint32(60, true) : 0;
  const mark = next ? text.slice(next, next + 4) : '';
  if (/^(LE|LX)/.test(mark) || EXTENDER.test(text)) it.kind = 'above';
  else if (/^(NE|PE\0\0)/.test(mark)) it.kind = 'windows';
  return it;
}

/** The first match in any of these files, with the name of the file. */
function seen(files: { name: string; text: string }[], what: RegExp): string | undefined {
  for (const { name, text } of files) { const m = what.exec(text); if (m) return `${m[1] ?? m[0]} (${name})`; }
}

/** A long list would push the rest off the printed page. */
const few = (names: string[]) => names.slice(0, 3).join(', ') + (names.length > 3 ? ', ...' : '');

export function examine(files: Files): Finding[] {
  const all = files.map(([path, bytes]) => ({ name: base(path), bytes }));
  // A part that the program loads by itself, .OVL or .OVR, can have any shape.
  const programs = all.filter((f) => PROGRAM.test(f.name)).map((f) => program(f.name, f.bytes));
  const scripts = all.filter((f) => /\.(BAT|CFG|INI|SYS)$/.test(f.name) && f.bytes.length < 256 * 1024).map((f) => ({ name: f.name, text: latin.decode(f.bytes) }));
  const main = programs.filter((p) => /\.(EXE|COM)$/.test(p.name));
  const broken = main.filter((p) => p.kind === 'broken');
  const dos = main.filter((p) => p.kind === 'dos' || p.kind === 'above');
  const out: Finding[] = [];
  const say = (point: Finding['point'], when: string, values?: Finding['values']) => { out.push({ point, when, values }); };

  // The largest program is most likely the one that people start.
  const big = dos.toSorted((a, b) => b.needs - a.needs)[0];
  if (!main.length) say('system', 'none');
  else if (main.every((p) => p.kind === 'windows')) say('system', 'windows', { what: main[0]!.name });
  else if (big) say('system', big.packed ? 'packed' : 'dos', { what: big.name });
  // It may be the very one that people start, so it is said even beside a whole one.
  if (broken.length) say('system', 'broken', { what: few(broken.map((p) => p.name)) });

  const above = dos.find((p) => p.kind === 'above');
  if (above) say('memory', 'above', { what: above.name });
  else if (big) {
    const when = big.needs <= RUN ? 'fits' : dos.every((p) => p.needs > TOP) ? 'tooMuch' : 'more';
    say('memory', when, { what: big.name, n: kb(big.needs), of: kb(RUN) });
  }

  const key = seen(programs, KEY) ?? all.find((f) => KEY_FILE.test(f.name))?.name;
  if (key) say('key', 'seen', { what: key });
  const pascal = dos.find((p) => p.text.includes(CRT));
  if (pascal) say('error200', 'seen', { what: pascal.name });
  const serial = seen([...programs, ...scripts], SERIAL);
  if (serial) say('serial', 'seen', { what: serial });
  const print = all.find((f) => PRINTER.test(f.name))?.name ?? scripts.find((s) => s.name.endsWith('.BAT') && PRINTS.test(s.text))?.name;
  if (print) say('print', 'seen', { what: print });
  return out;
}

const stem = (path: string) => path.replace(/\.[^.\\/]*$/, '').toUpperCase();
/** The kinds of dBase table, by their first byte. Our reader knows some of them. The others are named as another kind. */
export const KINDS = [0x03, 0x04, 0x30, 0x43, 0x63, 0x83, 0x8b, 0xcb, 0xf5, 0xfb];
/** Does this start like a dBase table? The name does not tell: Alankar calls its tables .TRP. Whether it is whole is for the reader to say. */
function dbase(b: Uint8Array): boolean {
  if (b.length < 44 || !KINDS.includes(b[0]!)) return false;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const [head, row] = [v.getUint16(8, true), v.getUint16(10, true)];
  return head >= 65 && row >= 2 && b[1] !== 0 && b[2]! <= 12 && b[3]! <= 31 && /^[A-Za-z_\x80-\xff][\w\x80-\xff]{0,10}(\0|$)/.test(latin.decode(b.subarray(32, 43))) && /[A-Z0-9+@]/.test(String.fromCharCode(b[43]!));
}

/** The dBase tables of a folder, and each one that our reader would not open, with its memo file. */
export interface Tables { of: number; refused: Files[] }
/** What the checker's reader says about one table. `undefined`: nothing is wrong with it. */
export type Trouble = 'some' | 'damaged' | undefined;

/** Opens each table with the reader that the checker uses too. */
export function open(files: Files, rules: Rules): Tables {
  const found = files.filter(([path, b]) => /\.DBF$/i.test(path) || dbase(b));
  const refused: Files[] = [];
  for (const [path, bytes] of found) {
    // Each table stands alone with its memo file. Together they would be copied once for every table.
    const memo = files.filter(([p]) => p !== path && stem(p) === stem(path) && /\.(DBT|FPT)$/i.test(p));
    const one: Files = [[base(path), bytes], ...memo.map(([p, b]): Files[number] => [base(p), b])];
    try {
      rules.keep('one', 'cp437', one);
      rules.ask('columns', { folder: 'one', file: one[0]![0], row: 1, typed: [] });
    } catch { refused.push(one); }
    rules.forget('one');
  }
  return { of: found.length, refused };
}

/** Which tables can be read, and what the reader has against the others. An empty table is refused above, because it has no row 1, and is fine here. */
export function tables({ of, refused }: Tables, trouble: (one: Files) => Trouble): Finding[] {
  if (!of) return [{ point: 'files', when: 'other' }];
  const bad = refused.map((one) => ({ name: one[0]![0], when: trouble(one) })).filter((b) => b.when);
  const n = of - bad.length;
  if (!bad.length) return [{ point: 'files', when: 'dbase', values: { n } }];
  return (['damaged', 'some'] as const).flatMap((when): Finding[] => {
    const names = bad.filter((b) => b.when === when).map((b) => b.name);
    const what = few(names);
    return names.length ? [{ point: 'files', when, values: { n, of, what } }] : [];
  });
}

/** Asks the checker's own reader (crates/dbf) why it refuses a table. Its codes are those of FileProblem in the contract. */
export function troubleWith(readBook: (meta: string, bytes: Uint8Array) => string, one: Files): Trouble {
  const [file, table] = one[0]!;
  const end = table.indexOf(0, 32);
  const meta = {
    storageTable: 'cp437', files: one.map(([name, b]) => [name, b.length]),
    tables: [{ file, reader: 'dbf', keyColumn: latin.decode(table.subarray(32, Math.min(43, end < 0 ? 43 : end))).trimEnd() }],
  };
  const all = new Uint8Array(one.reduce((n, [, b]) => n + b.length, 0));
  one.reduce((at, [, b]) => { all.set(b, at); return at + b.length; }, 0);
  const { Err: no } = JSON.parse(readBook(JSON.stringify(meta), all)) as { Err?: { code: string; at?: number } };
  if (!no) return undefined;
  // Byte 0 tells the kind of table. A field or a memo of a kind that we do not know is no damage either.
  return no.code === 'unknown_type' || (no.code === 'bad_header' && no.at === 0) ? 'some' : 'damaged';
}

/** The letter tables of old computers, the most common first. */
const TABLES = ['cp437', 'cp850', 'cp860', 'cp852', 'cp857', 'cp863', 'cp865', 'cp861', 'cp775', 'cp866', 'cp855', 'cp1125', 'cp737', 'cp869', 'cp862'];

/** The screen as bytes of one old table. A letter that no table has comes back in `lacks`. */
function cellsOf({ lines, old }: { lines: string[]; old: boolean }, rules: Rules): { table: string; rows: number; bytes: number[] } | { lacks: string } {
  const rows = [25, 43, 50].find((n) => lines.length <= n)!;
  // eslint-disable-next-line no-control-regex
  const text = Array.from({ length: rows }, (_, r) => { const line = lines[r] ?? ''; return line + ' '.repeat(80 - [...line].length); }).join('').replace(/[\0-\x1f]/g, ' ');
  if (old) return { table: 'cp437', rows, bytes: Array.from(text, (c) => c.charCodeAt(0)) };
  for (const table of TABLES) {
    const bytes = rules.ask('encode', { table, text });
    if (bytes?.length === rows * 80) return { table, rows, bytes };
  }
  const odd = [...new Set(text)].filter((c) => c > '~');
  const none = odd.filter((c) => TABLES.every((table) => !rules.ask('encode', { table, text: c })));
  return { lacks: (none.length ? none : odd).slice(0, 6).join(' ') };
}

/** One saved screen: is it an error that we know, and does it tell its keys? */
export function screen(got: { lines: string[]; old: boolean }, rules: Rules): Finding[] {
  const text = got.lines.join('\n');
  const out: Finding[] = [{ point: 'screen', when: 'letters' }];
  if (/runtime error 200\b/i.test(text)) out.push({ point: 'error200', when: 'said' });
  if (/(not enough|insufficient|out of) memory|too big to fit in memory|runtime error 203\b/i.test(text)) out.push({ point: 'memory', when: 'said' });
  const key = KEY.exec(text)?.[1];
  if (key) out.push({ point: 'key', when: 'seen', values: { what: key } });
  if (out.length > 1) return out;
  const cells = cellsOf(got, rules);
  if ('lacks' in cells) return [...out, { point: 'keys', when: 'odd', values: { what: cells.lacks } }];
  const { table, rows, bytes } = cells;
  const frame: Frame = { rows, cursor: [0, 0], cells: bytes.map((n) => n.toString(16).padStart(2, '0')).join(''), colours: '07'.repeat(rows * 80) };
  const keys = rules.ask('look', { frame, table }).keys;
  // The same old byte is another letter in another table. Then the key is named without its word.
  const what = [...new Set(keys.map((k) => (got.old && /[^ -~]/.test(k.word) ? k.key : `${k.key} ${k.word}`.trim())))].slice(0, 4).join(', ');
  out.push(keys.length ? { point: 'keys', when: 'some', values: { what } } : { point: 'keys', when: 'none' });
  return out;
}
