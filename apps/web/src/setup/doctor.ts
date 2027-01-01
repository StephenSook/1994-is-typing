// The start-up doctor. It looks in the bytes of a folder for things that stop a program, one program at a time. It never runs anything, and it
// says only what it saw. Which tables a program uses, and if all of its files are there, it cannot know, so it does not say so.
//
// A folder is whole, or it is not. It is not when one file could not be read, or one list of names did not come to its end. Then a file that we do not
// have can change what any two others mean together. So about such a folder we say only what one file proves by itself: what stands in the program that
// is started, and a table with a broken place in itself. One sentence says that the rest was not checked.
//
// "Damaged" is said only of a .DBF, and only for the broken places that `isBroken` knows. "Missing" is said only when no other file of the whole folder
// can be the one that is meant. In every other case the file was not checked. An owner who hears about a healthy customer file that it is damaged does
// not come back. An index can be made again by the old program, so nothing is said about one.
import type { Finding } from '../extras/fit/verdict';
import type { Files, Rules } from '../learn/rules';
import { compare, which, type Compared, type Known } from './known';
import { base, dosName, hasForm, isBlank, isBroken, isMemo, isTable, program, shapeOf, tableName, UNLISTED, UNOPENED, wantsMemo, type Program, type Shape } from './shapes';

/** What the old computer has for programs: 640 KB without our own printer helper. */
export const TOP = 640 * 1024 - 16_880;
/** The most that a program of ours asks for at its start: POS.EXE of the cash register. The test works it out again from the file. */
export const RUN = 511_050;
const kb = (bytes: number) => Math.ceil(bytes / 1024);

const latin = new TextDecoder('latin1');
/** Names of the makers of such keys, as they write them, and plain words for them. */
export const KEY = /(?<![A-Za-z])(HASP|HARDLOCK|Hardlock|SENTINEL|SuperPro|SUPERPRO|DESkey|KEYLOK|[Dd]ongle|DONGLE|[Hh]ardware [Kk]ey|HARDWARE KEY)(?![A-Za-z])/;
/** The drivers of such keys, by their whole names. Any other file can begin with the same letters, like HASPAID.EXE. */
const KEY_FILE = /^(HASPDOS\.SYS|HASPNT\.SYS|HASP95DL\.VXD|HASPVDD\.DLL|HARDLOCK\.(SYS|VXD)|SENTINEL\.(SYS|VXD|386)|SENTDOS\.SYS)$/i;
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

/** What the words in one file tell. */
interface Traces { key?: string; serial?: string; crt: boolean; prints: boolean }
/** `dos`: the whole path in capitals, for DOS makes no difference between large and small letters in a name. `stem`: the same without its last part,
    so a table and its memo file have the same one. Both are made once for each file. `unread`: our own reader fell over it. */
interface One { path: string; dos: string; stem: string; name: string; bytes: Uint8Array; shape: Shape | 'unread'; head?: Program; traces?: Traces }

const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');
/** The files under their answer to one question. So a large folder is gone through once for each question, not once for each file in it. */
function by(files: readonly One[], of: (f: One) => string): Map<string, One[]> {
  const out = new Map<string, One[]>();
  for (const f of files) { const same = out.get(of(f)); if (same) same.push(f); else out.set(of(f), [f]); }
  return out;
}
const stems = (files: One[]) => new Set(files.map((f) => f.stem));
/** The first part of a name as loosely as names can differ between two computers: no accents, no capitals, no folder. */
const loose = (f: One) => f.name.split('.')[0]!.normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase();

/** The same, with the name of a folder only once for all that is in it. */
function inFolders(files: One[]): string {
  return [...by(files, (f) => folderOf(f.path))].map(([folder, list]) => {
    const names = list.map((f) => f.name).join(', ');
    return !folder ? names : list.length > 1 ? `${folder}/ (${names})` : `${folder}/${names}`;
  }).join(', ');
}

const paths = (files: readonly { path: string }[]) => files.map((f) => f.path).join(', ');

/** A file that the browser could not open goes the way of one that our reader falls over. */
function bytesOf(b: Uint8Array): Uint8Array { if (b === UNOPENED) throw new Error('not opened'); return b; }

/** Every path without the folder that was dropped, which is the same for all. In the order of their names, so that it does not matter how
    the browser hands them over. `cut`: the folders that were not listed to their end. */
function inside(given: Files): { files: Files; cut: { path: string; name: string }[] } {
  const parts = given.map(([path]) => path.split('/').filter(Boolean));
  // The dropped folder itself can be the one that was cut.
  const root = parts.length > 0 && parts.every((p, i) => (p.length > 1 || given[i]![1] === UNLISTED) && p[0] === parts[0]![0]) ? 1 : 0;
  const all = given.map(([, bytes], i) => ({ path: parts[i]!.slice(root).join('/'), name: `${parts[i]!.slice(root).join('/') || parts[i]![0]!}/`, bytes })).sort((a, b) => (a.path < b.path ? -1 : 1));
  return { files: all.filter((f) => f.bytes !== UNLISTED).map(({ path, bytes }) => [path, bytes]), cut: all.filter((f) => f.bytes === UNLISTED) };
}

/** What one table is: opened, damaged, or of a kind that we do not know. `unchecked`: our readers do not open it, and that is all we know. Or two files
    have its name or the name of its memo file, and nobody knows which one the program gets. */
type State = 'opened' | 'some' | 'damaged' | 'unread' | 'unchecked';

/** What is asked of the files in one folder. The sheet names the program itself when it is one of them, and else the first file that is. */
const ASKS = {
  key: (f: One) => f.traces?.key,
  keyFile: (f: One) => KEY_FILE.test(f.name),
  crt: (f: One) => f.traces?.crt,
  serial: (f: One) => f.traces?.serial,
  printer: (f: One) => PRINTER.test(f.name),
  prints: (f: One) => f.traces?.prints,
};
type Asks = keyof typeof ASKS;
/** One folder, looked through once, however many programs stand in it. */
interface Folder { names: Map<string, One[]>; first: Record<Asks, One | undefined>; broken: Finding[] }
function folder(files: One[], broken: ReadonlyMap<One, string>): Folder {
  return {
    names: by(files, (f) => base(f.dos)),
    first: Object.fromEntries(Object.entries(ASKS).map(([ask, is]) => [ask, files.find(is)])) as Folder['first'],
    broken: ['broken', 'unchecked'].flatMap((when): Finding[] => { const what = files.filter((f) => broken.get(f) === when); return what.length ? [{ point: 'system', when, values: { what: paths(what) } }] : []; }),
  };
}

export async function examine(given: Files, rules: Rules, checker: Book, known: readonly Known[]): Promise<Examined> {
  const { files, cut } = inside(given);
  // A file that our reader falls over is named as that, and takes nothing away from the others.
  const unread = new Set<string>();
  const look = <T, E>(path: string, at: () => T, or: E): T | E => { try { return at(); } catch { unread.add(path); return or; } };

  const own = files.map(([path, bytes]) => look(path, () => shapeOf(path, bytesOf(bytes), NO_KINDS), undefined));
  const kinds = new Set(files.flatMap(([path, bytes], i) => (own[i] === 'table' && tableName(path, bytes)) || []));
  const all = files.map(([path, bytes], i): One => {
    const dos = dosName(path);
    // Only of these two can the name of another table tell more.
    const shape = own[i] === 'other' || own[i] === 'part' ? shapeOf(path, bytes, kinds) : own[i] ?? (/\.(EXE|COM)$/.test(dos) ? 'program' : 'unread');
    return { path, dos, stem: dos.replace(/\.[^./]*$/, ''), name: base(path), bytes, shape };
  });
  const programs = all.filter((f) => f.shape === 'program');
  const broken = new Map<One, string>();
  for (const f of all) {
    const script = /\.(BAT|CFG|INI|SYS)$/i.test(f.name);
    if (f.shape !== 'program' && f.shape !== 'part' && !script) continue;
    if (f.shape === 'program') f.head = look(f.path, () => program(f.name, bytesOf(f.bytes)), UNREAD);
    if (f.head) broken.set(f, f.head.kind);
    // Only its name says that it is a part of a program.
    else if (f.shape === 'part' && look(f.path, () => isBlank(f.bytes), false)) broken.set(f, 'unchecked');
    const text = f.head?.text ?? latin.decode(f.bytes);
    f.traces = { key: script ? undefined : KEY.exec(text)?.[1], serial: SERIAL.exec(text)?.[0], crt: !script && text.includes(CRT), prints: /\.BAT$/i.test(f.name) && prints(text) };
  }
  const sameName = by(all, (f) => f.dos);
  // One that was not read never goes to a reader as an empty file.
  const beside = new Map([...by(all.filter((f) => /\.(DBT|FPT)$/.test(f.dos) && !unread.has(f.path)), (f) => f.stem)]
    .map(([stem, memos]) => [stem, { memos, two: memos.some((m) => sameName.get(m.dos)!.length > 1) }]));
  const states = new Map(all.filter((f) => f.shape === 'table').map((f): [One, State] => {
    const { memos = [], two = false } = beside.get(f.stem) ?? {};
    return [f, look(f.path, () => {
      const state = isBroken(f.bytes) ? 'damaged' : two || sameName.get(f.dos)!.length > 1 ? 'unchecked' : stateOf(f.bytes, memos, rules, checker);
      return state === 'opened' || /\.DBF$/.test(f.dos) ? state : 'unchecked';
    }, 'unread')];
  }));
  // Two folders with one name for DOS are one folder there, and nobody knows what the program finds in it.
  const spelled = new Map<string, Set<string>>();
  for (const f of all) { const dos = folderOf(f.dos); spelled.set(dos, (spelled.get(dos) ?? new Set<string>()).add(folderOf(f.path))); }
  const sameFolder = [...spelled.values()].filter((list) => list.size > 1).flatMap((list) => [...list].map((path) => ({ path: `${path}/` })));
  const names = new Set(all.map((f) => base(f.dos)));
  const book = bookOf(all, states, sameName, sameFolder);

  // The one place that decides it, when every reader of ours is through. A file over which one of them fell is one that we do not have.
  const whole = !cut.length && !unread.size;
  const shut = [...cut.map((c) => ({ path: c.name })), ...all.filter((f) => unread.has(f.path))];
  const lost: Finding[] = shut.length ? [{ point: 'files', when: 'unread', values: { what: paths(shut) } }] : [];
  const broke = [...states].filter(([, state]) => state === 'damaged').map(([f]) => f);
  const sure: Finding[] = broke.length ? [{ point: 'files', when: 'damaged', values: { what: paths(broke) } }] : [];
  const rest: Finding[] = whole ? [] : [{ point: 'files', when: 'rest' }];
  const twice = book.some((f) => f.when === 'twice');
  const folders = new Map([...by(all, (f) => folderOf(f.dos))].map(([name, list]) => [name, folder(list, broken)]));
  const found = async (me: One): Promise<Finding[]> => {
    // When it is the only one, its own line says it already.
    const others = shut.length === 1 && unread.has(me.path) ? [] : lost;
    if (!whole) return [...sure, ...others, ...rest, ...startOf(me, folder([me], broken))];
    const near = folders.get(folderOf(me.dos))!;
    const ours = sameFolder.length ? undefined : await which(me.bytes, known);
    return [...(ours ? knownOf(await compare(ours, near.names), twice, names) : []), ...book, ...others, ...startOf(me, near)];
  };
  const none: Finding[] = [...(programs.length ? [] : folder(all, broken).broken), { point: 'system', when: programs.length ? 'pick' : 'none', values: { n: programs.length } }];
  return {
    n: given.length,
    programs: await Promise.all(programs.map(async (f) => ({ path: f.path, kind: f.head!.kind, found: await found(f) }))),
    rest: whole ? [...book, ...lost, ...none] : [...sure, ...lost, ...rest],
  };
}
const NO_KINDS: ReadonlySet<string> = new Set();
/** A program that could not be opened, or that our reader fell over. Nobody knows what it is. */
const UNREAD: Program = { text: '', kind: 'unread', needs: 0, packed: false, tail: false };

/** What the sheet says. With one program in the folder nobody has to choose it. */
export function about({ programs, rest }: Pick<Examined, 'programs' | 'rest'>, pick?: string): Finding[] {
  return (programs.length === 1 ? programs[0] : programs.find((p) => p.path === pick))?.found ?? rest;
}

/** `twice`: two files have one name for DOS. Then nobody knows which of them the program would get. `names`: of every file in the shop. One that stands
    in another folder is not missing, and nobody compared it. */
function knownOf({ name, lacks, changed }: Compared, twice: boolean, names: ReadonlySet<string>): Finding[] {
  const list = (when: string, what: string[]): Finding[] => (what.length ? [{ point: 'known', when, values: { name, what: what.join(', ') } }] : []);
  const other = [...list('lacks', lacks.filter((file) => !names.has(file))), ...list('changed', changed)];
  return other.length || lacks.length || twice ? other : [{ point: 'known', when: 'same', values: { name } }];
}

/** Every table of a whole folder by its state, and the files that belong to one. Each list is whole, so a name that is not in it is not meant. */
function bookOf(all: One[], states: Map<One, State>, sameName: Map<string, One[]>, sameFolder: { path: string }[]): Finding[] {
  const out: Finding[] = [];
  const say = (when: string, files: { path: string }[], what = paths(files)) => { if (files.length) out.push({ point: 'files', when, values: { what } }); };
  const tables = [...states.keys()];
  const at = (state: State) => tables.filter((f) => states.get(f) === state);
  const memos = all.filter((f) => f.shape === 'memo');
  const [ofTable, ofMemo, alike] = [stems(tables), stems(memos), by(all, loose)];
  // A table or a memo file that stands here without its other half. That one is missing only when no other file of the shop has a name like it. And a
  // name with more than 8 signs, or with other letters, can have been written in another way on the other half.
  const alone = (f: One) => alike.get(loose(f))!.length === 1 && /^[\w-]{1,8}\.(DBF|DBT|FPT)$/.test(base(f.dos));
  const noMemo = tables.filter((f) => !ofMemo.has(f.stem) && wantsMemo(f.bytes));
  for (const f of noMemo) if (!alone(f) && states.get(f) === 'opened') states.set(f, 'unchecked');
  const noTable = new Set(memos.filter((f) => !ofTable.has(f.stem) && isMemo(f.bytes) && alone(f)));
  const placesOf = new Map([...by(tables, (f) => base(f.dos))].map(([name, list]) => [name, new Set(list.map((f) => f.dos))]));

  say('damaged', at('damaged'));
  say('noMemo', noMemo.filter(alone));
  say('noTable', [...noTable]);
  say('twice', [...sameFolder, ...all.filter((f) => sameName.get(f.dos)!.length > 1)]);
  say('unchecked', [...at('unchecked'), ...memos.filter((f) => f.bytes.length < 512 || isBlank(f.bytes) || (!ofTable.has(f.stem) && !noTable.has(f)))]);
  say('twins', tables.filter((f) => placesOf.get(base(f.dos))!.size > 1));
  say('some', at('some'));
  say('opened', at('opened'), inFolders(at('opened')));
  // A table can have the name of a memo file. It was not checked, so nobody says that there is none.
  if (tables.every((f) => states.get(f) === 'some') && !memos.some((f) => isTable(f.bytes))) out.push({ point: 'files', when: 'other' });
  return out;
}

/** What is known to stop a program at its start. `near`: its folder, for it may start or read what stands beside it. */
function startOf(me: One, near: Folder): Finding[] {
  const out: Finding[] = [];
  const say = (point: Finding['point'], when: string, values?: Finding['values']) => { out.push({ point, when, values }); };
  const what = me.path;
  const head = me.head!;
  const { kind } = head;
  // Its own file first, so that a trouble in it is named before the same one in a helper.
  const first = (ask: Asks) => (ASKS[ask](me) ? me : near.first[ask]);
  if (kind === 'windows') say('system', 'windows', { what });
  else if (kind === 'unsure') say('system', 'maybeWindows', { what });
  else if (kind === 'unread') say('system', 'unread', { what });
  else if (kind === 'com') say('system', 'com', { what });
  else if (kind !== 'broken' && kind !== 'unchecked') say('system', head.packed ? 'packed' : 'dos', { what });
  out.push(...near.broken);
  if (head.tail && kind !== 'com') say('system', 'tail', { what });

  if (kind === 'above') say('memory', 'above', { what });
  else if (kind === 'extender') say('memory', 'unchecked', { what });
  else if (kind === 'dos' || kind === 'com') say('memory', head.needs <= RUN ? 'fits' : head.needs > TOP ? 'tooMuch' : 'more', { what, n: kb(head.needs), of: kb(RUN) });

  const [key, keyFile, pascal, serial, print] = [first('key'), first('keyFile'), first('crt'), first('serial'), first('printer') ?? first('prints')];
  if (key ?? keyFile) say('key', 'seen', { what: key ? `${key.traces!.key!} (${key.path})` : keyFile!.path });
  if (pascal) say('error200', 'seen', { what: pascal.path });
  if (serial) say('serial', 'seen', { what: `${serial.traces!.serial!} (${serial.path})` });
  if (print) say('print', 'seen', { what: print.path });
  return out;
}

/** Opens one healthy table with its memo file: first with our fast reader, and when that says no, with the reader of the checker. */
function stateOf(b: Uint8Array, memos: One[], rules: Rules, book: Book): State {
  // Only its name says that this is a table.
  if (!hasForm(b)) return 'unchecked';
  // The readers get names of ours. So large and small letters, and the last part of a name, make no difference to them.
  const one: Files = [[TABLE, b], ...memos.map((m): Files[number] => [`TABLE${m.dos.slice(-4)}`, m.bytes])];
  try {
    rules.keep('one', PAGE, one);
    rules.ask('columns', { folder: 'one', file: TABLE, row: 1, typed: [] });
    return 'opened';
  } catch (e) {
    // Our reader broke down over it. Then we do not say that we opened it.
    if (e instanceof WebAssembly.RuntimeError) throw e;
    /* An empty table has no row 1. The checker knows that. */
  } finally { rules.forget('one'); }
  const end = b.indexOf(0, 32);
  // One letter table for the name of the column and for the rows. With two, the reader does not find a column with an old letter in its name.
  const keyColumn = book.decode(PAGE, b.slice(32, Math.min(43, end < 0 ? 43 : end))).trimEnd();
  const meta = { storageTable: PAGE, files: one.map(([name, bytes]) => [name, bytes.length]), tables: [{ file: TABLE, reader: 'dbf', keyColumn }] };
  const joined = new Uint8Array(one.reduce((n, [, bytes]) => n + bytes.length, 0));
  one.reduce((at, [, bytes]) => { joined.set(bytes, at); return at + bytes.length; }, 0);
  const { Err: no } = JSON.parse(book.read_book(JSON.stringify(meta), joined)) as { Err?: { code: string; at?: number } };
  if (!no) return 'opened';
  // A field of a kind that it does not know, and byte 0, which tells the kind of table. We only guess which column is the key, so the same key twice is
  // no fault, and neither are more rows than it can hold at once. So every other no means only that we did not check this table.
  return no.code === 'unknown_type' || (no.code === 'bad_header' && no.at === 0) ? 'some' : 'unchecked';
}
const PAGE = 'cp437';
const TABLE = 'TABLE.DBF';
