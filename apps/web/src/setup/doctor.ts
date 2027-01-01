// The start-up doctor. It looks for known troubles in the bytes of a folder, and gives one answer for each program in it, never one for all
// of them together. It never runs anything, and it says only what it saw.
import type { Finding } from '../extras/fit/verdict';
import type { Files, Rules } from '../learn/rules';
import { base, isWhole, KINDS, program, shapeOf, tableNames, type Program, type Shape } from './shapes';

/** What the old computer has for programs: 640 KB without our own printer helper. */
export const TOP = 640 * 1024 - 16_880;
/** The most that a program of ours asks for at its start: POS.EXE of the cash register. The test works it out again from the file. */
export const RUN = 511_050;
const kb = (bytes: number) => Math.ceil(bytes / 1024);

const latin = new TextDecoder('latin1');
/** Names of the makers of such keys, as they write them, and plain words for them. */
export const KEY = /(?<![A-Za-z])(HASP|HARDLOCK|Hardlock|SENTINEL|SuperPro|SUPERPRO|DESkey|KEYLOK|[Dd]ongle|DONGLE|[Hh]ardware [Kk]ey|HARDWARE KEY)(?![A-Za-z])/;
const KEY_FILE = /^(HASP|HARDLOCK|SENTINEL|KEYLOK)/i;
/** The start of the unit CRT of Turbo Pascal 7: not ax, not dx, mov cx 55, div cx. On a fast computer the result has no room, and that is error 200. */
const CRT = '\xf7\xd0\xf7\xd2\xb9\x37\x00\xf7\xf1';
const SERIAL = /(?<![A-Za-z0-9.])COM[1-4](?![A-Za-z0-9])/;
const PRINTER = /^(DOSPRN|PRN2FILE|PRINTFIL|LPT2FILE)/i;
/** A line of a start file that sends something to the printer itself. */
const PRINTS = /^\s*@?\s*(PRINT\s|(COPY|TYPE|ECHO)\b.*(>|\s)\s*(PRN|LPT[1-3])\b)/im;

/** One program that a person can start, and what was seen about it and its own files. */
export interface Candidate { path: string; kind: Program['kind']; found: Finding[] }
/** `rest`: what there is to say when no program is there, or when nobody has said which one it is. */
export interface Examined { programs: Candidate[]; rest: Finding[] }
/** The two doors of the checker that the doctor uses (crates/checker). */
export interface Book { read_book(meta: string, bytes: Uint8Array): string; decode(name: string, bytes: Uint8Array): string }

interface One { path: string; folder: string; name: string; bytes: Uint8Array; shape: Shape }
/** What the words in one file tell. Looked up once, however many programs stand beside it. */
interface Traces { key?: string; serial?: string; crt: boolean; prints: boolean; text: string }

const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');
const stem = (path: string) => path.replace(/\.[^./]*$/, '').toUpperCase();
/** A long list would push the rest off the printed page. */
const few = (names: string[]) => names.slice(0, 3).join(', ') + (names.length > 3 ? ', ...' : '');

/** Every path without the folder that was dropped, which is the same for all. */
function inside(files: Files): Files {
  const parts = files.map(([path]) => path.split('/').filter(Boolean));
  const root = parts.length > 0 && parts.every((p) => p.length > 1 && p[0] === parts[0]![0]) ? 1 : 0;
  return files.map(([, bytes], i) => [parts[i]!.slice(root).join('/'), bytes]);
}

/** Does the program say this name? Only as a whole word, in any case. */
const names = (text: string, word: string) => new RegExp(`(?<![A-Za-z0-9_])${word.replace(/[^A-Za-z0-9_]/g, '\\$&')}(?![A-Za-z0-9_])`, 'i').test(text);

const DATA: Shape[] = ['table', 'index', 'memo'];
/** The folders whose tables are this program's own. Its own folder is one. A folder below is one when no other program lives on the way to it,
    its tables are not second copies of nearer ones, and the program says the names of half of them or more. */
function ownFolders(all: One[], { folder }: One, saying: Traces[]): Set<string> {
  const own = new Set([folder]);
  const up = folder ? `${folder}/` : '';
  const homes = new Set(all.filter((f) => f.shape === 'program').map((f) => f.folder));
  const below = [...new Set(all.filter((f) => DATA.includes(f.shape)).map((f) => f.folder))].filter((f) => f !== folder && f.startsWith(up)).sort((a, b) => a.split('/').length - b.split('/').length);
  for (const at of below) {
    const way = at.slice(up.length).split('/');
    if (way.some((_, i) => homes.has(up + way.slice(0, i + 1).join('/')))) continue;
    const near = new Set(all.filter((f) => f.shape === 'table' && own.has(f.folder)).map((f) => f.name.toUpperCase()));
    const fresh = all.filter((f) => f.shape === 'table' && f.folder === at && !near.has(f.name.toUpperCase()));
    if (fresh.length && fresh.filter((f) => saying.some((t) => names(t.text, stem(f.name)))).length * 2 >= fresh.length) own.add(at);
  }
  return own;
}

/** What is wrong with one table. `undefined`: nothing. */
type Trouble = 'some' | 'damaged' | undefined;

export async function examine(given: Files, rules: Rules, book: Book, pause: () => Promise<void> = async () => { /* nobody waits */ }): Promise<Examined> {
  const files = inside(given);
  const kinds = tableNames(files);
  const all = files.map(([path, bytes]): One => ({ path, folder: folderOf(path), name: base(path), bytes, shape: shapeOf(path, bytes, kinds) }));
  const programs = all.filter((f) => f.shape === 'program');

  const heads = new Map<One, Program>();
  const traces = new Map<One, Traces>();
  for (const f of all) {
    const script = /\.(BAT|CFG|INI|SYS)$/i.test(f.name) && f.bytes.length < 256 * 1024;
    if (f.shape !== 'program' && f.shape !== 'part' && !script) continue;
    if (f.shape === 'program') heads.set(f, program(f.name, f.bytes));
    const text = heads.get(f)?.text ?? latin.decode(f.bytes);
    traces.set(f, { key: script ? undefined : KEY.exec(text)?.[1], serial: SERIAL.exec(text)?.[0], crt: !script && text.includes(CRT), prints: /\.BAT$/i.test(f.name) && PRINTS.test(text), text });
    await pause();
  }
  const troubles = new Map<One, Trouble>();
  for (const f of all) if (f.shape === 'table') { troubles.set(f, trouble(f, all, rules, book)); await pause(); }

  const about = (me: One): Finding[] => {
    const head = heads.get(me)!;
    const own = ownFolders(all, me, [me, ...all.filter((f) => f.folder === me.folder && f.shape !== 'program')].flatMap((f) => traces.get(f) ?? []));
    return [...bookOf(all, own, troubles), ...startOf(me, head, all.filter((f) => f.folder === me.folder || (own.has(f.folder) && f.shape === 'other')), heads, traces)];
  };
  const rest: Finding[] = programs.length ? [{ point: 'system', when: 'pick', values: { n: programs.length } }]
    : [...bookOf(all, new Set(all.map((f) => f.folder)), troubles), { point: 'system', when: 'none' }];
  return { programs: programs.map((f) => ({ path: f.path, kind: heads.get(f)!.kind, found: about(f) })), rest };
}

/** What the sheet says. With one program in the folder nobody has to choose it. */
export function about({ programs, rest }: Examined, pick?: string): Finding[] {
  return (programs.length === 1 ? programs[0] : programs.find((p) => p.path === pick))?.found ?? rest;
}

/** The tables, indexes and memo files in the program's own folders, and the folders with more that are not its own. */
function bookOf(all: One[], own: Set<string>, troubles: Map<One, Trouble>): Finding[] {
  const mine = all.filter((f) => own.has(f.folder));
  const found = mine.filter((f) => f.shape === 'table');
  const out: Finding[] = [];
  const say = (when: string, values?: Finding['values']) => { out.push({ point: 'files', when, values }); };
  const n = found.filter((f) => !troubles.get(f)).length;
  const apart = [...new Set(all.filter((f) => f.shape === 'table' && !own.has(f.folder)).map((f) => f.folder || '/'))];
  if (!found.length && !apart.length) say('other');
  else if (n && n === found.length) say('dbase', { n });
  for (const when of ['damaged', 'some'] as const) {
    const bad = found.filter((f) => troubles.get(f) === when).map((f) => f.path);
    if (bad.length) say(when, { n, of: found.length, what: few(bad) });
  }
  // The cash register calls a file of its own .IDX. Without any dBase table beside it, that is no index of ours to judge.
  const more = found.length ? mine.filter((f) => f.shape === 'index' || f.shape === 'memo') : [];
  const cut = more.filter((f) => !isWhole(f.shape as 'index' | 'memo', f.name, f.bytes));
  if (cut.length) say('cut', { what: few(cut.map((f) => f.path)) });
  const unchecked = more.filter((f) => f.shape === 'index' && !cut.includes(f));
  if (unchecked.length) say('unchecked', { n: unchecked.length, what: few(unchecked.map((f) => f.path)) });
  if (apart.length) say('apart', { what: few(apart) });
  return out;
}

/** The known start-up troubles of one program. `near`: it and the files beside it, which it may start or read. */
function startOf(me: One, head: Program, near: One[], heads: Map<One, Program>, traces: Map<One, Traces>): Finding[] {
  const out: Finding[] = [];
  const say = (point: Finding['point'], when: string, values?: Finding['values']) => { out.push({ point, when, values }); };
  const what = me.path;
  // Its own file first, so that a trouble in it is named before the same one in a helper.
  const order = [me, ...near.filter((f) => f !== me)];
  const broken = order.filter((f) => heads.get(f)?.kind === 'broken' || (f.shape === 'part' && !f.bytes.length));
  const { kind } = head;
  if (kind === 'windows') say('system', 'windows', { what });
  else if (kind === 'com') say('system', 'com', { what });
  else if (kind !== 'broken') say('system', head.packed ? 'packed' : 'dos', { what });
  if (broken.length) say('system', 'broken', { what: few(broken.map((f) => f.path)) });
  if (head.tail && kind !== 'com') say('system', 'tail', { what });

  if (kind === 'above') say('memory', 'above', { what });
  else if (kind === 'dos' || kind === 'com') say('memory', head.needs <= RUN ? 'fits' : head.needs > TOP ? 'tooMuch' : 'more', { what, n: kb(head.needs), of: kb(RUN) });

  const first = (trace: 'key' | 'serial') => { for (const f of order) { const t = traces.get(f)?.[trace]; if (t) return `${t} (${f.path})`; } };
  const key = first('key') ?? order.find((f) => KEY_FILE.test(f.name))?.path;
  if (key) say('key', 'seen', { what: key });
  const pascal = order.find((f) => traces.get(f)?.crt);
  if (pascal) say('error200', 'seen', { what: pascal.path });
  const serial = first('serial');
  if (serial) say('serial', 'seen', { what: serial });
  const print = order.find((f) => PRINTER.test(f.name)) ?? order.find((f) => traces.get(f)?.prints);
  if (print) say('print', 'seen', { what: print.path });
  return out;
}

/** Opens one table with its memo file: first with our fast reader, and when that says no, with the reader of the checker, which says why. */
function trouble(table: One, all: One[], rules: Rules, book: Book): Trouble {
  const memo = all.filter((f) => f !== table && f.folder === table.folder && stem(f.name) === stem(table.name) && /\.(DBT|FPT)$/i.test(f.name));
  const one = [table, ...memo].map((f): Files[number] => [f.name, f.bytes]);
  try {
    rules.keep('one', PAGE, one);
    rules.ask('columns', { folder: 'one', file: table.name, row: 1, typed: [] });
    return undefined;
  } catch { /* An empty table has no row 1. The checker tells that from damage. */ } finally { rules.forget('one'); }
  const b = table.bytes;
  if (!KINDS.includes(b[0]!) || b.length < 65) return 'damaged';
  const end = b.indexOf(0, 32);
  // One letter table for the name of the column and for the rows. With two, an old letter in the name would look like damage.
  const keyColumn = book.decode(PAGE, b.slice(32, Math.min(43, end < 0 ? 43 : end))).trimEnd();
  const meta = { storageTable: PAGE, files: one.map(([name, bytes]) => [name, bytes.length]), tables: [{ file: table.name, reader: 'dbf', keyColumn }] };
  const joined = new Uint8Array(one.reduce((n, [, bytes]) => n + bytes.length, 0));
  one.reduce((at, [, bytes]) => { joined.set(bytes, at); return at + bytes.length; }, 0);
  const { Err: no } = JSON.parse(book.read_book(JSON.stringify(meta), joined)) as { Err?: { code: string; at?: number } };
  if (!no) return undefined;
  // Byte 0 tells the kind of table. A field or a memo of a kind that we do not know is no damage either.
  return no.code === 'unknown_type' || (no.code === 'bad_header' && no.at === 0) ? 'some' : 'damaged';
}
const PAGE = 'cp437';
