// What one file is, told by its own bytes: a table, an index, a memo file, a program or something else. One file is one thing only,
// so the same bytes can never count twice. Nothing is run.

const latin = new TextDecoder('latin1');
/** Stands for the bytes of a file that the browser could not open. Only this one thing, for an empty file is a file too. */
export const UNOPENED = new Uint8Array(0);
/** Stands for a folder that the browser did not list to its end. Some of what is in it we never heard of. */
export const UNLISTED = new Uint8Array(0);
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
export const base = (path: string) => path.split('/').at(-1)!;
/** A name as DOS compares it. Only a to z: JavaScript would make MASS out of Maß too. A letter with an accent stays as it is, so at worst a file
    counts as missing. */
export const dosName = (name: string) => name.replace(/[a-z]/g, (c) => c.toUpperCase());
const kindOf = (path: string) => /\.([^.]*)$/.exec(dosName(base(path)))?.[1] ?? '';

/** The kinds of dBase table, by their first byte. Our reader knows some of them. The others are named as another kind. */
export const KINDS: ReadonlySet<number | undefined> = new Set([0x03, 0x04, 0x30, 0x43, 0x63, 0x83, 0x8b, 0xcb, 0xf5, 0xfb]);
/** Kind, and a head of whole fields of 32 bytes. Nothing else goes to our readers, for other bytes can make them fall over. */
export function hasForm(b: Uint8Array): boolean {
  if (b.length < 12 || !KINDS.has(b[0])) return false;
  const [head, row] = [view(b).getUint16(8, true), view(b).getUint16(10, true)];
  // Some programs put one byte more behind the fields, and Visual FoxPro puts 263.
  return row >= 2 && head >= 65 && (head % 32 === 1 || head % 32 === 2 || (head - 263) % 32 === 1);
}
/** With a true day of the last change too. That much is left of a table that was cut after 12 bytes, and by this alone we know one under any name. */
export const isTable = (b: Uint8Array) => hasForm(b) && b[2]! <= 12 && b[3]! <= 31;

const INDEX = ['NTX', 'CDX', 'IDX', 'NDX', 'MDX'];
const isNtx = (b: Uint8Array) => b.length >= 22 && [6, 7].includes(view(b).getUint16(0, true)) && view(b).getUint16(12, true) === view(b).getUint16(14, true) + 8 && view(b).getUint32(4, true) % 1024 === 0;
const isCdx = (b: Uint8Array) => b.length >= 16 && view(b).getUint32(0, true) >= 1024 && view(b).getUint32(0, true) % 512 === 0 && between(view(b).getUint16(12, true), 1, 240) && (b[14]! & 0x60) > 0 && b[15]! <= 1;
const isNdx = (b: Uint8Array) => b.length >= 20 && view(b).getUint32(0, true) < view(b).getUint32(4, true) && view(b).getUint32(4, true) * 512 === b.length && view(b).getUint16(18, true) === Math.ceil(view(b).getUint16(12, true) / 4) * 4 + 8;
const between = (n: number, from: number, to: number) => n >= from && n <= to;
/** The head of a memo file holds the number of its next free block, and then nothing for a long way. */
function isMemo(b: Uint8Array): boolean {
  if (b.length < 512 || b.subarray(24, 512).some((n) => n)) return false;
  const [size, next] = blocks(b);
  return next > 0 && between(next * size - b.length, -size, size);
}
/** The size of its blocks and the next free one. FoxPro writes the high byte first, dBase and Clipper the low one. */
function blocks(b: Uint8Array): [size: number, next: number] {
  const size = view(b).getUint16(6);
  return size && !b[4] && !b[5] ? [size, view(b).getUint32(0)] : [512, view(b).getUint32(0, true)];
}

/** Nothing but one sign, as a bad disk leaves it. */
export const isBlank = (b: Uint8Array) => b.every((n) => n === b[0]);

/** Does this table have a column whose words stand in a memo file? Its own head says so, also when it has no row yet. */
export function wantsMemo(b: Uint8Array): boolean {
  if (!isTable(b)) return false;
  const head = Math.min(view(b).getUint16(8, true), b.length);
  for (let at = 32; at + 32 <= head && b[at] !== 13; at += 32) if ('MGP'.includes(String.fromCharCode(b[at + 11]!))) return true;
  return false;
}
/** The kinds of table whose inside we know: their list of fields and their rows have this form, and no other. */
const PLAIN: ReadonlySet<number | undefined> = new Set([0x03, 0x83, 0xf5, 0xfb]);
/** Is there a broken place in this table itself? This list is all that we call damage: the file is shorter than its rows, its list of fields does not
    end where its head ends, a row is not as long as its fields, or a row has a mark that no row has. Each can be seen in these bytes alone, so neither
    the name of the file, nor another file, nor a reader that gives up can make a table damaged. */
export function isBroken(b: Uint8Array): boolean {
  if (!isTable(b)) return false;
  const [head, width, rows] = [view(b).getUint16(8, true), view(b).getUint16(10, true), view(b).getUint32(4, true)];
  const end = head + rows * width;
  if (b.length < end) return true;
  if (!PLAIN.has(b[0])) return false;
  // Clipper keeps the length of a long text in two bytes. Others leave something else in the second one.
  let [at, short, long] = [32, 1, 1];
  for (; at < head && b[at] !== 13; at += 32) {
    short += b[at + 16]!;
    long += b[at + 16]! + (b[at + 11] === 0x43 ? 256 * b[at + 17]! : 0);
  }
  // Behind its end stands nothing, one more byte, or the 263 of Visual FoxPro.
  const behind = head - at;
  if ((behind !== 1 && behind !== 2 && behind !== 264) || (short !== width && long !== width)) return true;
  // Byte 15 says that the rows are in secret writing.
  for (let row = head; !b[15] && row < end; row += width) if (b[row] !== 0x20 && b[row] !== 0x2a) return true;
  return false;
}

export type Shape = 'table' | 'index' | 'memo' | 'program' | 'part' | 'other';
/** `tables`: the last parts of names that tables have in this folder. Alankar calls its tables .TRP, so what is left of a .TRP is looked at too. */
export function shapeOf(path: string, b: Uint8Array, tables: ReadonlySet<string>): Shape {
  const kind = kindOf(path);
  const program = kind === 'EXE' || kind === 'COM';
  // Bytes come before names: a table stays a table when somebody calls it BOOK.COM.
  if (isTable(b)) return 'table';
  if (isNtx(b) || isCdx(b) || isNdx(b)) return 'index';
  if (kind === 'DBT' || kind === 'FPT' || (program && isMemo(b))) return 'memo';
  if (INDEX.includes(kind)) return 'index';
  if (kind === 'DBF' || (!program && tables.has(kind))) return 'table';
  return program ? 'program' : kind === 'OVL' || kind === 'OVR' ? 'part' : 'other';
}
/** The last part of its name, if it is a table. */
export const tableName = (path: string, b: Uint8Array): string | undefined => (isTable(b) && !/\.(EXE|COM)$/i.test(path) && kindOf(path)) || undefined;

/** Every page of a Clipper index that its root leads to. Each of 1,024 bytes, and each inside the file. */
function ntxWhole(b: Uint8Array): boolean {
  if (!isNtx(b) || b.length < 2048 || b.length % 1024) return false;
  const v = view(b);
  const item = v.getUint16(12, true);
  const seen = new Set<number>();
  const todo = [v.getUint32(4, true)];
  for (let page = todo.pop(); page !== undefined; page = todo.pop()) {
    if (page < 1024 || page % 1024 || page + 1024 > b.length || seen.has(page)) return false;
    seen.add(page);
    const count = v.getUint16(page, true);
    if (4 + 2 * count > 1024) return false;
    for (let i = 0; i <= count; i++) {
      const at = v.getUint16(page + 2 + 2 * i, true);
      if (at + (i < count ? item : 4) > 1024) return false;
      const child = v.getUint32(page + at, true);
      if (child) todo.push(child);
    }
  }
  return true;
}

/** Every page of a FoxPro index: first the list of its names, then the tree of each name. */
function cdxWhole(b: Uint8Array): boolean {
  if (!isCdx(b) || b.length < 1536 || b.length % 512) return false;
  const v = view(b);
  const seen = new Set<number>();
  const todo: [at: number, key: number, names: boolean][] = [[v.getUint32(0, true), v.getUint16(12, true), true]];
  for (let next = todo.pop(); next; next = todo.pop()) {
    const [at, key, names] = next;
    if (at < 512 || at % 512 || at + 512 > b.length || seen.has(at)) return false;
    seen.add(at);
    const [leaf, count] = [(v.getUint16(at, true) & 2) > 0, v.getUint16(at + 2, true)];
    for (const side of [v.getUint32(at + 4, true), v.getUint32(at + 8, true)]) if (side !== 0xffffffff && side + 512 > b.length) return false;
    if (!leaf) {
      if (12 + count * (key + 8) > 512) return false;
      for (let i = 0; i < count; i++) todo.push([v.getUint32(at + 12 + i * (key + 8) + key + 4), key, names]);
    } else if (names) {
      // Each name leads to a head of its own, 1,024 bytes, and that to the root of its tree.
      const [mask, size] = [v.getUint32(at + 14, true), b[at + 23]!];
      if (24 + count * size > 512 || size < 1 || size > 8) return false;
      for (let i = 0; i < count; i++) {
        let low = 0;
        for (let j = Math.min(size, 4) - 1; j >= 0; j--) low = low * 256 + b[at + 24 + i * size + j]!;
        const head = (low & mask) >>> 0;
        if (head % 512 || head + 1024 > b.length) return false;
        todo.push([v.getUint32(head, true), v.getUint16(head + 12, true), false]);
      }
    }
  }
  return true;
}

/** Does all of this index or memo file seem to be there? It says nothing about whether an index fits its table. */
export function isWhole(shape: 'index' | 'memo', path: string, b: Uint8Array): boolean {
  if (b.length < 512) return false;
  if (shape === 'memo') { const [size, next] = blocks(b); return next > 0 && (next - 1) * size < b.length; }
  const kind = kindOf(path);
  if (kind === 'NTX' || isNtx(b)) return ntxWhole(b);
  if (kind === 'CDX' || isCdx(b)) return cdxWhole(b);
  if (b.length % 512) return false;
  if (kind === 'NDX') return isNdx(b);
  return kind === 'MDX' ? b.length >= 2048 : view(b).getUint32(0, true) + 512 <= b.length && view(b).getUint32(8, true) <= b.length;
}

const EXTENDER = /DOS\/4GW?|DOS\/16M|DPMI16BI|PMODE\/W|CWSDPMI|Phar Lap/;
/** `broken`: a part of it is not there, or its head lies. `unsure`: it has the letters of a second head, but not a whole one. `com`: it has no head, so nobody can see if it is whole. `unread`: we have not looked inside. */
export interface Program { text: string; kind: 'dos' | 'windows' | 'above' | 'com' | 'unsure' | 'broken' | 'unread'; needs: number; packed: boolean; tail: boolean }

/** Do these parts stand behind `from`, in any order, none over another, and all inside the file? One without bytes has no place to check. */
function apart(parts: { from: number; size: number }[], from: number, end: number): boolean {
  for (const part of parts.filter((p) => p.size).sort((a, b) => a.from - b.from)) {
    if (part.from < from) return false;
    from = part.from + part.size;
  }
  return from <= end;
}

/** A new kind of program has a second head. Its two letters alone can stand anywhere.
    We say Windows only when the second head agrees with itself and with the file in every place that we read. A file built by hand so that it does
    agree is a program for Windows to us too. */
function secondHead(v: DataView, text: string, at: number): 'windows' | 'above' | 'unsure' | undefined {
  const end = v.byteLength;
  if (at + 64 > end) return;
  const word = (n: number) => v.getUint16(at + n, true);
  const long = (n: number) => v.getUint32(at + n, true);
  const sure = (yes: boolean, kind: 'windows' | 'above') => (yes ? kind : 'unsure');
  if (text.startsWith('PE\0\0', at)) {
    const [parts, list] = [word(6), 24 + word(20)];
    if (!between(parts, 1, 96) || list < 120 || ![0x10b, 0x20b].includes(word(24)) || at + list + 40 * parts > end) return 'unsure';
    const all = Array.from({ length: parts }, (_, i) => ({ size: long(list + 40 * i + 16), from: long(list + 40 * i + 20), first: long(40) - long(list + 40 * i + 12) }));
    // Byte 84 tells where all heads end. The first step of the program stands in a part with bytes.
    return sure(long(84) >= at + list + 40 * parts && apart(all, long(84), end) && all.some(({ size, first }) => between(first, 0, size - 1)), 'windows');
  }
  if (text.startsWith('NE', at)) {
    // Its lists stand in this order: parts, pictures, own names, other files, their names, entries. Byte 54 names the system: 2 and 4 are Windows.
    const [parts, lists] = [word(28), [word(34), word(36), word(38), word(40), word(42), word(4)]];
    if (!parts || lists[0]! < 64 || lists[0]! + 8 * parts > lists[1]! || lists.some((n, i) => i > 0 && n < lists[i - 1]!)) return 'unsure';
    // Behind them, if given, a list of more names. Its place is counted from the start of the file.
    const [behind, names] = [at + word(4) + word(6), { from: long(44), size: word(32) }];
    // All of these lists stand inside the file before the first of its parts is read. A file can be cut in the middle of them.
    if (Math.max(behind, names.from + names.size) > end || ((names.from || names.size) && names.from < behind)) return 'unsure';
    // A part without a place and a size has no bytes in the file. With a place, a size of 0 means 64 KB. A size without a place is no part.
    const all = Array.from({ length: parts }, (_, i) => lists[0]! + 8 * i).map((n) => ({ from: word(n) * 2 ** word(50), size: word(n + 2) || (word(n) && 65536) }));
    const entry = all[word(22) - 1];
    return sure([2, 4].includes(v.getUint8(at + 54)) && apart(all, Math.max(behind, names.from + names.size), end) && !!entry && word(20) < entry.size, 'windows');
  }
  if (!/^L[EX]/.test(text.slice(at, at + 2))) return;
  return sure(at + 176 <= end && !word(2) && between(word(8), 1, 3) && long(20) > 0 && long(40) === 4096 && long(64) >= 172 && between(long(68), 1, 255) && at + long(64) + 24 * long(68) <= end, 'above');
}

/** What the head of a program file says about it, when everything that it names is in the file. */
export function program(path: string, b: Uint8Array): Program {
  const text = latin.decode(b);
  const it: Program = { text, kind: 'broken', needs: b.length + 256, packed: false, tail: false };
  if (!/^(MZ|ZM)/.test(text)) {
    // It is loaded as it is, in one piece of 64 KB, and a text is not a program.
    if (kindOf(path) === 'COM' && b.length > 0 && b.length <= 0xff00 && b.some((n) => n) && !b.every((n) => between(n, 32, 126) || [9, 10, 13, 26].includes(n))) it.kind = 'com';
    return it;
  }
  if (b.length < 28) return it;
  const v = view(b);
  const word = (at: number) => v.getUint16(at, true);
  const [last, pages, places, head, least, list] = [word(2), word(4), word(6), word(8) * 16, word(10) * 16, word(24)];
  const whole = pages * 512 - (last ? 512 - last : 0);
  // Where its first step stands, counted round in 1 MB as the old computer does.
  const first = head + ((word(22) * 16 + word(20)) & 0xfffff);
  if (!pages || last >= 512 || head < 28 || whole > b.length || first >= whole || (places && (list < 28 || list + 4 * places > head))) return it;
  // Before it starts, the old computer mends one address at each of these places.
  for (let at = list; at < list + 4 * places; at += 4) if (head + word(at + 2) * 16 + word(at) + 2 > whole) return it;
  // A head alone is no program.
  if (isBlank(b.subarray(head, whole))) return it;
  it.needs = whole - head + least + 256;
  it.packed = /^(LZ09|LZ91)/.test(text.slice(28, 32)) || /PKLITE|UPX!/.test(text.slice(0, 1024));
  // A new kind of program has a small DOS part in front that only says "not in DOS". Bytes 60 to 63 of it then name the place of a second head.
  // In an old program they can belong to the list of places, or hold what was left in the memory of its maker's computer.
  const next = head >= 64 && !(places && list < 64 && list + 4 * places > 60) ? v.getUint32(60, true) : 0;
  const second = next ? secondHead(v, text, next) : undefined;
  if (second) it.kind = second;
  else if (list >= 64 ? next : between(next, 64, 0xffffff)) return it;
  else it.kind = EXTENDER.test(text) ? 'above' : 'dos';
  // Many programs bring more parts behind the first one, without a list of them in the head.
  it.tail = (it.kind === 'dos' || it.kind === 'above') && b.subarray(whole).some((n) => n);
  return it;
}
