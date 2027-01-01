// The start-up doctor. It looks in the bytes of a folder for things that stop a program, one program at a time. It never runs anything, and it
// says only what it saw. Which tables a program uses, and if all of its files are there, it cannot know, so it does not say so.
import type { Finding } from '../extras/fit/verdict';
import type { Files, Rules } from '../learn/rules';
import { compare, type Compared, type Known } from './known';
import { base, isBlank, isShort, isWhole, KINDS, program, shapeOf, tableNames, wantsMemo, type Program, type Shape } from './shapes';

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
const SERIAL = /(?<![A-Za-z0-9.])COM[1-4](?![A-Za-z0-9])/i;
/** Known print helpers, and only as a program. A text can have such a name too. */
const PRINTER = /^(DOSPRN|PRN2FILE|PRINTFIL|LPT2FILE)[^.]*\.(EXE|COM)$/i;
/** A line of a start file that sends something to the printer itself. */
const PRINTS = /^\s*@?\s*(PRINT\s|(COPY|TYPE|ECHO)\b.*(>|\s)\s*(PRN|LPT[1-3])\b)/i;
/** DOS reads 127 signs of a line and no more. So a longer line is no reason to look longer. */
const prints = (text: string) => text.split(/[\r\n]+/).some((line) => PRINTS.test(line.slice(0, 127)));

/** One program that a person can start, and what was seen about it and the folder. */
export interface Candidate { path: string; kind: Program['kind']; found: Finding[] }
/** `n`: how many files were read. `rest`: what there is to say when no program is there, or when nobody has said which one it is. */
export interface Examined { n: number; programs: Candidate[]; rest: Finding[] }
/** The two doors of the checker that the doctor uses (crates/checker). */
export interface Book { read_book(meta: string, bytes: Uint8Array): string; decode(name: string, bytes: Uint8Array): string }

/** `folder`: in capitals, for DOS makes no difference between large and small letters in a name. */
interface One { path: string; folder: string; name: string; bytes: Uint8Array; shape: Shape }
/** What the words in one file tell. Looked up once, however many programs stand beside it. */
interface Traces { key?: string; serial?: string; crt: boolean; prints: boolean }

const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');
const stem = (path: string) => path.replace(/\.[^./]*$/, '').toUpperCase();
const paths = (files: One[]) => files.map((f) => f.path).join(', ');

/** The same, with the name of a folder only once for all that is in it. */
function inFolders(files: One[]): string {
  const by = new Map<string, string[]>();
  for (const f of files) by.set(folderOf(f.path), [...by.get(folderOf(f.path)) ?? [], f.name]);
  return [...by].map(([folder, names]) => (!folder ? names.join(', ') : names.length > 1 ? `${folder}/ (${names.join(', ')})` : `${folder}/${names[0]!}`)).join(', ');
}

/** Every path without the folder that was dropped, which is the same for all. In the order of their names, so that it does not matter how
    the browser hands them over. */
function inside(files: Files): Files {
  const parts = files.map(([path]) => path.split('/').filter(Boolean));
  const root = parts.length > 0 && parts.every((p) => p.length > 1 && p[0] === parts[0]![0]) ? 1 : 0;
  return files.map(([, bytes], i): Files[number] => [parts[i]!.slice(root).join('/'), bytes]).sort(([a], [b]) => (a < b ? -1 : 1));
}

/** What one table is: opened, damaged, or of a kind that we do not know. */
type State = 'opened' | 'some' | 'damaged';

export async function examine(given: Files, rules: Rules, checker: Book, known: readonly Known[]): Promise<Examined> {
  const files = inside(given);
  const kinds = tableNames(files);
  const all = files.map(([path, bytes]): One => ({ path, folder: folderOf(path).toUpperCase(), name: base(path), bytes, shape: shapeOf(path, bytes, kinds) }));
  const programs = all.filter((f) => f.shape === 'program');

  const heads = new Map<One, Program>();
  const traces = new Map<One, Traces>();
  for (const f of all) {
    const script = /\.(BAT|CFG|INI|SYS)$/i.test(f.name);
    if (f.shape !== 'program' && f.shape !== 'part' && !script) continue;
    if (f.shape === 'program') heads.set(f, program(f.name, f.bytes));
    const text = heads.get(f)?.text ?? latin.decode(f.bytes);
    traces.set(f, { key: script ? undefined : KEY.exec(text)?.[1], serial: SERIAL.exec(text)?.[0], crt: !script && text.includes(CRT), prints: /\.BAT$/i.test(f.name) && prints(text) });
  }
  const states = new Map(all.filter((f) => f.shape === 'table').map((f) => [f, stateOf(f, all, rules, checker)]));

  const book = bookOf(all, states);
  const found = async (me: One): Promise<Finding[]> => {
    const near = all.filter((f) => f.folder === me.folder);
    const ours = await compare(me, near, known);
    return [...(ours ? knownOf(ours, book.some((f) => f.when === 'twice')) : []), ...book, ...startOf(me, near, heads, traces)];
  };
  return {
    n: files.length,
    programs: await Promise.all(programs.map(async (f) => ({ path: f.path, kind: heads.get(f)!.kind, found: await found(f) }))),
    rest: [...book, { point: 'system', when: programs.length ? 'pick' : 'none', values: { n: programs.length } }],
  };
}

/** What the sheet says. With one program in the folder nobody has to choose it. */
export function about({ programs, rest }: Pick<Examined, 'programs' | 'rest'>, pick?: string): Finding[] {
  return (programs.length === 1 ? programs[0] : programs.find((p) => p.path === pick))?.found ?? rest;
}

/** `twice`: two files have one name for DOS. Then nobody knows which of them the program would get. */
function knownOf({ name, lacks, changed }: Compared, twice: boolean): Finding[] {
  const out: Finding[] = [];
  if (lacks.length) out.push({ point: 'known', when: 'lacks', values: { name, what: lacks.join(', ') } });
  if (changed.length) out.push({ point: 'known', when: 'changed', values: { name, what: changed.join(', ') } });
  return out.length || twice ? out : [{ point: 'known', when: 'same', values: { name } }];
}

/** Every table in the folder by its state, and the files that belong to one. Each list is whole, so a name that is not in it is not meant. */
function bookOf(all: One[], states: Map<One, State>): Finding[] {
  const out: Finding[] = [];
  const say = (when: string, files: One[]) => { if (files.length) out.push({ point: 'files', when, values: { what: paths(files) } }); };
  const tables = [...states.keys()];
  const at = (state: State) => tables.filter((f) => states.get(f) === state);
  const beside = (f: One, others: One[]) => others.some((o) => o.folder === f.folder && stem(o.name) === stem(f.name));
  const memos = all.filter((f) => f.shape === 'memo');
  const helpers = [...memos, ...all.filter((f) => f.shape === 'index' && /\.CDX$/i.test(f.name))];
  // The cash register calls a file of its own .IDX. Without any dBase table beside it, that is no index of ours to judge.
  const more = all.filter((f) => (f.shape === 'index' || f.shape === 'memo') && tables.some((t) => t.folder === f.folder));
  // So little can be left of a table that nothing in it says what it was. Then only the files that belong to it tell.
  const maybe = all.filter((f) => f.shape === 'other' && beside(f, helpers) && !beside(f, tables));

  say('damaged', at('damaged'));
  say('maybe', maybe);
  say('cut', more.filter((f) => !isWhole(f.shape as 'index' | 'memo', f.name, f.bytes)));
  say('noMemo', tables.filter((f) => wantsMemo(f.bytes) && !beside(f, memos)));
  say('noTable', memos.filter((f) => !beside(f, [...tables, ...maybe])));
  say('twice', all.filter((f) => all.some((o) => o !== f && o.path.toUpperCase() === f.path.toUpperCase())));
  say('twins', tables.filter((f) => tables.some((o) => o.folder !== f.folder && o.name.toUpperCase() === f.name.toUpperCase())));
  say('some', at('some'));
  const opened = at('opened');
  if (opened.length) out.push({ point: 'files', when: 'opened', values: { what: inFolders(opened) } });
  else if (!at('damaged').length) out.push({ point: 'files', when: 'other' });
  return out;
}

/** What is known to stop a program at its start. `near`: it and the files beside it, which it may start or read. */
function startOf(me: One, near: One[], heads: Map<One, Program>, traces: Map<One, Traces>): Finding[] {
  const out: Finding[] = [];
  const say = (point: Finding['point'], when: string, values?: Finding['values']) => { out.push({ point, when, values }); };
  const what = me.path;
  const head = heads.get(me)!;
  const { kind } = head;
  // Its own file first, so that a trouble in it is named before the same one in a helper.
  const order = [me, ...near.filter((f) => f !== me)];
  const broken = order.filter((f) => heads.get(f)?.kind === 'broken' || (f.shape === 'part' && isBlank(f.bytes)));
  if (kind === 'windows') say('system', 'windows', { what });
  else if (kind === 'unsure') say('system', 'maybeWindows', { what });
  else if (kind === 'com') say('system', 'com', { what });
  else if (kind !== 'broken') say('system', head.packed ? 'packed' : 'dos', { what });
  if (broken.length) say('system', 'broken', { what: paths(broken) });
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
function stateOf(table: One, all: One[], rules: Rules, book: Book): State {
  const b = table.bytes;
  // First of all, for a cut table of a strange kind is a cut table.
  if (!KINDS.includes(b[0]!) || b.length < 65 || isShort(b)) return 'damaged';
  const memo = all.filter((f) => f !== table && f.folder === table.folder && stem(f.name) === stem(table.name) && /\.(DBT|FPT)$/i.test(f.name));
  const one = [table, ...memo].map((f): Files[number] => [f.name, f.bytes]);
  try {
    rules.keep('one', PAGE, one);
    rules.ask('columns', { folder: 'one', file: table.name, row: 1, typed: [] });
    return 'opened';
  } catch { /* An empty table has no row 1. The checker tells that from damage. */ } finally { rules.forget('one'); }
  const end = b.indexOf(0, 32);
  // One letter table for the name of the column and for the rows. With two, an old letter in the name would look like damage.
  const keyColumn = book.decode(PAGE, b.slice(32, Math.min(43, end < 0 ? 43 : end))).trimEnd();
  const meta = { storageTable: PAGE, files: one.map(([name, bytes]) => [name, bytes.length]), tables: [{ file: table.name, reader: 'dbf', keyColumn }] };
  const joined = new Uint8Array(one.reduce((n, [, bytes]) => n + bytes.length, 0));
  one.reduce((at, [, bytes]) => { joined.set(bytes, at); return at + bytes.length; }, 0);
  const { Err: no } = JSON.parse(book.read_book(JSON.stringify(meta), joined)) as { Err?: { code: string; at?: number } };
  if (!no) return 'opened';
  // Byte 0 tells the kind of table. A field or a memo of a kind that we do not know is no damage either.
  return no.code === 'unknown_type' || (no.code === 'bad_header' && no.at === 0) ? 'some' : 'damaged';
}
const PAGE = 'cp437';
