// @vitest-environment node
// What we do not know must never become a finding. Each file of each folder in turn is locked, comes too late, or is not on the list that the browser
// gave. Then no "missing", "damaged", "changed" or "the same" may stand on the sheet that the whole folder does not give, and nothing that was seen in
// another file may get lost.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Finding } from '../../src/extras/fit/verdict';
import { lineOf, weigh } from '../../src/extras/fit/verdict';
import type { Files, Rules } from '../../src/setup/rules';
import * as checker from '../../src/local/checker/web.js';
import { about, examine } from '../../src/setup/doctor';
import { readAll, walk, type Picked } from '../../src/setup/folder';
import { KNOWN } from '../../src/setup/known-lists';
import { bytes, exe, memo, readers, real, table } from './kit';

let rules: Rules;
beforeAll(async () => { rules = await readers(); });

/** One folder with every trouble that a sentence of ours names. */
const mess = (): Files => [
  ['MESS/SHOP.EXE', exe()], ['MESS/EMPTY.EXE', new Uint8Array(0)], ['MESS/SHOP.OVL', new Uint8Array(600)], ['MESS/WORDS.DBF', table('ANNA', '1')], ['MESS/WORDS.DBT', memo()],
  ['MESS/ALONE.DBF', table()], ['MESS/LEFT.DBT', memo()], ['MESS/TORN.DBF', table().slice(0, 100)], ['MESS/GOOD.TRP', table()], ['MESS/GOOD.DBT', memo()],
  ['MESS/BAD.TRP', bytes('nothing of a table is left')], ['MESS/BAD.DBT', memo()], ['MESS/REST.OLD', bytes('a table, once')], ['MESS/REST.DBT', memo()],
  ['MESS/SHORT.NTX', new Uint8Array(700)], ['MESS/TWO.DBF', table()], ['MESS/TWO.DBT', memo()], ['MESS/OLD/TWO.DBF', table()], ['MESS/OLD/TWO.DBT', memo()], ['MESS/OLD/ONE.DBF', table()],
];
const FOLDERS: [name: string, files: () => Files, start?: string][] = [
  ['sccv', () => real('sccv')], ['fluxo', () => real('fluxo')], ['alankar', () => real('alankar')], ['camera3', () => real('camera3')], ['dhpos', () => real('dhpos'), 'POS.EXE'], ['a folder with every trouble', mess, 'SHOP.EXE'],
];

type How = 'unread' | 'late' | 'cut';
const never = () => new Promise<ArrayBuffer>(() => { /* the cloud disk has no line */ });
/** What the browser hands over, with these files not read. */
function some(files: Files, not: ReadonlyMap<string, How>): Picked[] {
  const out: Picked[] = [];
  for (const [path, b] of files) {
    const how = not.get(path);
    const read = how === 'unread' ? () => Promise.reject(new DOMException('locked', 'NotReadableError')) : how === 'late' ? never : () => Promise.resolve(b.buffer as ArrayBuffer);
    if (how === 'cut') out.push({ path: path.split('/').slice(0, -1).join('/'), cut: true } as Picked);
    else out.push({ path, file: { size: b.length, arrayBuffer: read } as unknown as File });
  }
  return out;
}
const say = async (picked: Picked[], start?: string) => about(await examine(await readAll(picked, 1), rules, checker, KNOWN), start);

/** One sentence about one file. */
interface Said { when: string; point: string; what: string; file: string }
/** "OLD/ (A.DBF, B.DBF)" means OLD/A.DBF and OLD/B.DBF. */
const flat = (what: string) => what.replace(/(\S+\/) \(([^)]*)\)/g, (_, folder: string, names: string) => names.split(', ').map((name) => folder + name).join(', '));
const each = (found: Finding[]): Said[] => found.flatMap(({ point, when, values }) =>
  flat(String(values?.what ?? values?.name ?? '')).split(', ').map((what) => ({ point, when, what, file: /\(([^)]*)\)$/.exec(what)?.[1] ?? what })));
const key = ({ point, when, what }: Said) => `${point} ${when} ${what}`;
/** The tables of these folders with a broken place in themselves. No other file can change that. */
const PROVED: Record<string, string[]> = { fluxo: ['IMPRESS.DBF'], 'a folder with every trouble': ['TORN.DBF'] };

/** What is wrong with this answer about a folder that is not whole, next to the one for the whole folder. */
function faults(whole: Finding[], part: Finding[], not: ReadonlyMap<string, How>, proved: string[]): string[] {
  const all = new Set(each(whole).map(key));
  const here = each(part);
  const has = new Set(here.map(key));
  const gone = new Set([...not.keys()].map((path) => path.split('/').slice(1).join('/')));
  const program = (s: Said) => !['files', 'known'].includes(s.point);
  return [
    ...here.filter((s) => s.point === 'known' || (s.point === 'files' && !['damaged', 'unread', 'rest'].includes(s.when))).map((s) => `too much: ${key(s)}`),
    ...here.filter((s) => (program(s) || s.when === 'damaged') && s.when !== 'unread' && !all.has(key(s))).map((s) => `made up: ${key(s)}`),
    ...proved.filter((file) => !gone.has(file) && !has.has(`files damaged ${file}`)).map((file) => `lost: damaged ${file}`),
    // What the program that is started tells about itself stays.
    ...each(whole).filter((s) => program(s) && s.point === 'system' && !['broken', 'unchecked'].includes(s.when) && !gone.has(s.file) && !has.has(key(s))).map((s) => `lost: ${key(s)}`),
    ...(part.filter((f) => f.when === 'rest').length === 1 ? [] : ['nobody says that the rest was not checked']),
    ...part.filter((f) => f.when === 'unread' && !f.values?.what).map(() => 'unread without a name'),
  ];
}

describe.each(FOLDERS)('%s', (folderName, make, start) => {
  const proved = PROVED[folderName] ?? [];
  it('one file is locked, late or not on the list', async () => {
    const files = make();
    const whole = await say(some(files, new Map()), start);
    for (const file of proved) expect(each(whole).map(key)).toContain(`files damaged ${file}`);
    const wrong: string[] = [];
    let n = 0;
    for (const [path] of files) for (const how of ['unread', 'late', 'cut'] as const) {
      const not = new Map([[path, how]]);
      if (path.endsWith(`/${start}`) && how === 'cut') continue;
      const part = await say(some(files, not), start);
      n++;
      wrong.push(...faults(whole, part, not, proved).map((w) => `${path} ${how}: ${w}`));
      const name = how === 'cut' ? `${path.split('/').slice(0, -1).join('/')}/`.split('/').slice(1).join('/') || `${path.split('/')[0]}/` : path.split('/').slice(1).join('/');
      if (!each(part).some((s) => s.when === 'unread' && s.what === name)) wrong.push(`${path} ${how}: nobody says that ${name} was not read`);
    }
    expect(wrong).toEqual([]);
    expect(n).toBeGreaterThanOrEqual(3 * files.length - 1);
  }, 120_000);
  it('two at once, and a program for Windows beside them still stops it', async () => {
    const files: Files = [...make(), [`${make()[0]![0].split('/')[0]}/WIN.EXE`, exe({ next: 'PE\0\0' })]];
    const whole = { main: await say(some(files, new Map()), start ?? files.find(([p]) => p.endsWith('.EXE'))![0].split('/')[1]), win: await say(some(files, new Map()), 'WIN.EXE') };
    expect(weigh({}, whole.win).verdict).toBe('stops');
    const main = start ?? files.find(([p]) => p.endsWith('.EXE'))![0].split('/')[1]!;
    const wrong: string[] = [];
    let [n, sheets] = [0, 0];
    const others = files.slice(0, -1).map(([path]) => path);
    // Every pair, each in one of the four ways in turn. With ALL=1 each in all four, which takes four times as long.
    const ways = [['unread', 'unread'], ['unread', 'cut'], ['cut', 'unread'], ['cut', 'cut']] as const;
    const pairs = others.flatMap((a, i) => others.slice(i + 1).map((b) => [a, b] as const));
    for (const [i, [a, b]] of pairs.entries()) for (const [x, y] of process.env.ALL ? ways : [ways[i % 4]!]) {
      const not = new Map<string, How>([[a, x], [b, y]]);
      const all = await examine(await readAll(some(files, not), 1000), rules, checker, KNOWN);
      n++;
      for (const [pick, full] of [[main, whole.main], ['WIN.EXE', whole.win]] as const) {
        if (!all.programs.some((p) => p.path === pick)) continue;
        sheets++;
        const part = about(all, pick);
        wrong.push(...faults(full, part, not, proved).map((w) => `${a} ${x}, ${b} ${y}, ${pick}: ${w}`));
        if (full.some((f) => lineOf(f).rule.mark === 'stops') && weigh({}, part).verdict !== 'stops') wrong.push(`${a} ${b}: the stop is lost`);
      }
    }
    expect(wrong.slice(0, 20)).toEqual([]);
    expect(n).toBe(pairs.length * (process.env.ALL ? 4 : 1));
    // A test that compares nothing would be green too.
    expect(sheets).toBeGreaterThan(1.5 * n);
  }, 600_000);
});

it('the folder with every trouble gives every one of these sentences, so each of them is tested', async () => {
  const said = new Set(each(await say(some(mess(), new Map()), 'SHOP.EXE')).map((s) => s.when));
  for (const when of ['damaged', 'unchecked', 'noMemo', 'noTable', 'broken', 'twins', 'opened']) expect(said, when).toContain(when);
});
it('H2: a healthy table whose memo file is locked is not damaged, and not opened either', async () => {
  const pair: Files = [['S/WORDS.DBF', table('ANNA', '1')], ['S/WORDS.DBT', memo()]];
  expect(each(await say(some(pair, new Map()))).map(key)).toContain('files opened WORDS.DBF');
  expect(each(await say(some(pair, new Map([['S/WORDS.DBT', 'unread' as const]])))).map(key)).toEqual(['files unread WORDS.DBT', 'files rest ']);
});
it('H2: no reader of ours gets a memo file that was not read, as if it were an empty one', async () => {
  const sizes: number[] = [];
  const seen = { ...rules, keep: (id: string, page: string, files: Files) => { sizes.push(...files.map(([, b]) => b.length)); rules.keep(id, page, files); } };
  const book = { decode: checker.decode, read_book: (meta: string, b: Uint8Array) => { sizes.push(...(JSON.parse(meta) as { files: [string, number][] }).files.map(([, n]) => n)); return checker.read_book(meta, b); } };
  const pair: Files = [['S/WORDS.DBF', table('ANNA', '1')], ['S/WORDS.DBT', memo()]];
  await examine(await readAll(some(pair, new Map([['S/WORDS.DBT', 'unread' as const]])), 20), seen, book, KNOWN);
  expect(sizes.length).toBeGreaterThan(0);
  expect(sizes).not.toContain(0);
});
it('a long text in a form that we cannot judge is no damage', async () => {
  const other = memo();
  // So begins a text of dBASE IV.
  other.set([0xff, 0xff, 8, 0, 20, 0, 0, 0], 512);
  const plain = table('ANNA', '1');
  plain[0] = 0x03;
  const files = async (pair: Files) => each(await say(some(pair, new Map()))).filter((s) => s.point === 'files').map(key);
  expect(await files([['S/WORDS.DBF', table('ANNA', '1')], ['S/WORDS.DBT', other]])).toEqual(['files unchecked WORDS.DBF']);
  expect(await files([['S/WORDS.DBF', plain], ['S/WORDS.DBT', memo()]])).toEqual(['files some WORDS.DBF', 'files other ']);
});
describe('only a broken place in the table itself is damage', () => {
  const files = async (list: Files, not: [string, How][] = []) => each(await say(some(list, new Map(not)))).filter((s) => s.point === 'files').map(key);
  const changed = (b: Uint8Array, at: number, to: number) => { const out = b.slice(); out[at] = to; return out; };
  const words = (t: Uint8Array, m = memo()): Files => [['S/WORDS.DBF', t], ['S/WORDS.DBT', m]];
  it.each([['month', 2, 13], ['day', 3, 32]])('a date that our own detector does not know, in the %s: the locked memo file is no damage', async (_, at, to) => {
    const list = words(changed(table('ANNA', '1'), at, to));
    expect(await files(list)).toContain('files opened WORDS.DBF');
    for (const how of ['unread', 'cut'] as const) expect((await files(list, [['S/WORDS.DBT', how]])).join()).not.toMatch(/damaged|unchecked|noMemo/);
  });
  it.each([['the mark of a deleted row', 98, 33], ['the end of its list of fields', 96, 7], ['the size of a row', 10, 20]])('damage in the table itself stays, whatever is locked beside it: %s', async (_, at, to) => {
    const list = words(changed(table('ANNA', '1'), at, to));
    expect(await files(list)).toContain('files damaged WORDS.DBF');
    for (const how of ['unread', 'cut'] as const) expect(await files(list, [['S/WORDS.DBT', how]])).toContain('files damaged WORDS.DBF');
  });
  it('a fault in the memo file is not said of the table', async () => {
    const list: Files = [...words(table('ANNA', '1'), new Uint8Array(0)), ['S/NOTE.TXT', bytes('x')]];
    expect(await files(list)).toEqual(['files unchecked WORDS.DBF', 'files unchecked WORDS.DBT']);
    expect(await files(list, [['S/NOTE.TXT', 'unread']])).toEqual(['files unread NOTE.TXT', 'files rest ']);
  });
  it.each([['A.DBT', 'a.dbt'], ['a.dbt', 'A.DBT']])('two memo files with one name for DOS: both are named, and the table is not judged (%s empty)', async (empty, good) => {
    const list: Files = [['S/A.DBF', table('ANNA', '1')], [`S/${empty}`, new Uint8Array(0)], [`S/${good}`, memo()]];
    const got = await files(list);
    expect(got).toEqual(expect.arrayContaining(['files twice A.DBT', 'files twice a.dbt', 'files unchecked A.DBF']));
    expect(got.join()).not.toMatch(/files (damaged|opened|other)/);
    for (const name of [empty, good]) expect(await files(list, [[`S/${name}`, 'unread']])).toEqual([`files unread ${name}`, 'files rest ']);
  });
  it('two tables with one name for DOS are not judged, and damage in a table stays beside two memo files of one name', async () => {
    expect(await files([['S/A.DBF', table()], ['S/a.dbf', table()], ['S/A.DBT', memo()]])).toEqual(expect.arrayContaining(['files unchecked A.DBF', 'files unchecked a.dbf']));
    const got = await files([['S/A.DBF', changed(table('ANNA', '1'), 98, 33)], ['S/A.DBT', memo()], ['S/a.dbt', memo()]]);
    expect(got).toContain('files damaged A.DBF');
    expect(got.join()).not.toMatch(/unchecked A\.DBF/);
  });
  it('a file that only its name calls a table is not called damaged', async () => {
    const locked: Files[number] = ['S/NOTE.TXT', bytes('x')];
    // The first byte of this one is no kind of table. And nothing but the other .TRP says that the second one was ever a table.
    for (const list of [[['S/A.DBF', bytes('x'.repeat(900))]], [['S/GOOD.TRP', table()], ['S/GOOD.DBT', memo()], ['S/BAD.TRP', Uint8Array.of(3, 1)]]] satisfies Files[]) {
      expect((await files(list)).join()).toMatch(/files unchecked (A\.DBF|BAD\.TRP)/);
      expect(await files([...list, locked], [['S/NOTE.TXT', 'unread']])).toEqual(['files unread NOTE.TXT', 'files rest ']);
    }
  });
  it('a part of a program that holds nothing is named also when there is no program', async () => {
    expect(each(await say(some([['S/A.OVL', new Uint8Array(600)], ['S/B.DBF', table()]], new Map()))).map(key)).toContain('system unchecked A.OVL');
  });
  it('a last part of a name that was learned in another folder decides nothing when something is locked', async () => {
    const list: Files = [['S/GO.EXE', exe()], ['S/A.OVL', new Uint8Array(600)], ['S/A.DBT', memo()], ['S/B/X.OVL', table()]];
    expect(await files(list)).toContain('files unchecked A.OVL');
    for (const how of ['unread', 'cut'] as const) {
      const got = each(await say(some(list, new Map([['S/B/X.OVL', how]])))).map(key);
      expect(got.join()).not.toMatch(/broken|noTable|damaged|files unchecked/);
      expect(got).toContain('system dos GO.EXE');
    }
  });
});
it('a folder of which nothing could be opened keeps its names', async () => {
  const files: Files = [['S/SHOP.EXE', exe()], ['S/A.DBF', table()]];
  const got = await say(some(files, new Map([['S/SHOP.EXE', 'unread'], ['S/A.DBF', 'late']])));
  expect(each(got).map(key)).toEqual(['files unread A.DBF', 'files unread SHOP.EXE', 'files rest ', 'system unread SHOP.EXE']);
});

describe('H1: on the way in', () => {
  const quick = (b: Uint8Array) => ({ arrayBuffer: () => Promise.resolve(b.buffer as ArrayBuffer) }) as unknown as File;
  const stuck = { arrayBuffer: never } as unknown as File;
  it('one file that never comes costs no other one, wherever it stands', async () => {
    for (const at of [0, 30, 49, 50, 109]) {
      const picked: Picked[] = Array.from({ length: 110 }, (_, i) => ({ path: `S/${i}`, file: i === at ? stuck : quick(Uint8Array.of(i)) }));
      const got = await readAll(picked, 60);
      expect(got.flatMap(([, b], i) => (b.length ? [] : [i])), `${at}`).toEqual([at]);
      expect(got.every(([, b], i) => i === at || b[0] === i)).toBe(true);
    }
  });
  it('a program for Windows behind 50 other files still stops it', async () => {
    const picked: Picked[] = [{ path: 'S/CLOUD.DAT', file: stuck }, ...Array.from({ length: 49 }, (_, i) => ({ path: `S/${i}.DAT`, file: quick(bytes('x')) })), { path: 'S/WIN.EXE', file: quick(exe({ next: 'PE\0\0' })) }];
    expect(weigh({}, about(await examine(await readAll(picked, 60), rules, checker, KNOWN))).verdict).toBe('stops');
  });
  it('what comes after the time limit changes nothing any more, and no more is opened', async () => {
    let give: (b: ArrayBuffer) => void = () => { /* set below */ };
    let opened = 0;
    const slow = Array.from({ length: 60 }, (_, i) => ({ path: `S/${i}`, file: { arrayBuffer: () => { opened++; return new Promise<ArrayBuffer>((done) => { give = done; }); } } as unknown as File }));
    const got = await readAll(slow, 20);
    give(Uint8Array.of(1).buffer);
    await new Promise((done) => setTimeout(done, 10));
    expect(got.every(([, b]) => b.length === 0)).toBe(true);
    expect(opened).toBe(50);
  });
});

describe('H3: a list that breaks off', () => {
  /** A browser never answers at once, but after the call is over. */
  const later = (then: () => void) => { setTimeout(then); };
  const entry = (fullPath: string, b: Uint8Array) => ({ isFile: true, isDirectory: false, fullPath, file: (done: (f: File) => void) => { later(() => { done({ size: b.length, arrayBuffer: () => Promise.resolve(b.buffer as ArrayBuffer) } as unknown as File); }); } }) as unknown as FileSystemEntry;
  /** Gives these groups, and then an end, a fault, or nothing for ever. */
  const folder = (fullPath: string, groups: FileSystemEntry[][], then: 'end' | 'fault' | 'stuck') => ({ isFile: false, isDirectory: true, fullPath, createReader: () => {
    const left = [...groups];
    return { readEntries: (done: (e: FileSystemEntry[]) => void, fail: (e: Error) => void) => { later(() => { const more = left.shift(); if (more) done(more); else if (then === 'end') done([]); else if (then === 'fault') fail(new Error('the disk is gone')); }); } };
  } }) as unknown as FileSystemEntry;
  const fluxo = () => real('fluxo').map(([path, b]) => entry(`/${path}`, b));
  const without = () => fluxo().filter((e) => !e.fullPath.endsWith('HISTORIC.DBF'));
  /** The test holds the clock. So what the disk does hand over is there before the time is over, also when this computer is busy. */
  const walked = async (...entries: FileSystemEntry[]) => {
    vi.useFakeTimers();
    try {
      const got: Awaited<ReturnType<typeof walk>>[] = [];
      void walk(entries, () => false, 60).then((all) => { got.push(all); });
      await vi.advanceTimersByTimeAsync(60);
      const [all] = got;
      if (!all) throw new Error('the time is over, and the walk still waits');
      if (typeof all === 'string') throw new Error(all);
      return all;
    } finally { vi.useRealTimers(); }
  };
  const read = async (...entries: FileSystemEntry[]) => each(await say(await walked(...entries))).map(key);
  it.each(['fault', 'stuck'] as const)('%s: what is not on it is not missing, and what was read stays', async (then) => {
    const got = await read(folder('/FLUXO', [without()], then));
    expect(got.filter((s) => s.startsWith('known'))).toEqual([]);
    expect(got).toContain('files rest ');
    expect(got).toContain('files unread FLUXO/');
    expect(got).toContain('files damaged IMPRESS.DBF');
    expect(got).toContain('system dos FCAIXA.EXE');
    // With its list whole, the same folder does lack it.
    expect(await read(folder('/FLUXO', [without()], 'end'))).toContain('known lacks HISTORIC.DBF');
  });
  it('a stuck folder inside takes nothing from the one around it', async () => {
    const got = await read(folder('/FLUXO', [[folder('/FLUXO/OLD', [], 'stuck'), ...fluxo()]], 'end'));
    expect(got).toContain('files damaged IMPRESS.DBF');
    expect(got).toContain('system dos FCAIXA.EXE');
    expect(got).toContain('files unread OLD/');
  });
  it('H1: a program for Windows in the first part of a list that never ends still stops it', async () => {
    const got = await walked(folder('/S', [[entry('/S/WIN.EXE', exe({ next: 'PE\0\0' })), entry('/S/A.DBF', table())]], 'stuck'));
    expect(got.filter((p) => p.file).map((p) => p.path)).toEqual(['/S/WIN.EXE', '/S/A.DBF']);
    expect(weigh({}, await say(got)).verdict).toBe('stops');
  });
  it('a file that the disk never hands over is named, and the rest is read', async () => {
    const shut = { isFile: true, isDirectory: false, fullPath: '/FLUXO/HISTORIC.DBF', file: () => { /* nothing for ever */ } } as unknown as FileSystemEntry;
    const got = await read(folder('/FLUXO', [[shut, ...without()]], 'end'));
    expect(got).toContain('files unread HISTORIC.DBF');
    expect(got).toContain('files damaged IMPRESS.DBF');
  });
});
