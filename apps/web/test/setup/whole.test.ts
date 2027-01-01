// @vitest-environment node
// What we do not know must never become a finding. Each file of each folder in turn is locked, comes too late, or is not on the list that the browser
// gave. Then no "missing", "damaged", "changed" or "the same" may stand on the sheet that the whole folder does not give, and nothing that was seen in
// another file may get lost.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Finding } from '../../src/extras/fit/verdict';
import { lineOf, weigh } from '../../src/extras/fit/verdict';
import type { Files, Rules } from '../../src/learn/rules';
import * as checker from '../../src/local/checker/web.js';
import { about, examine } from '../../src/setup/doctor';
import { readAll, walk, type Picked } from '../../src/setup/folder';
import { KNOWN } from '../../src/setup/known-lists';
import { bytes, exe, memo, readers, real, table } from './kit';

let rules: Rules;
beforeAll(async () => { rules = await readers(); });

/** One folder with every trouble that a sentence of ours names. */
const mess = (): Files => [
  ['MESS/SHOP.EXE', exe()], ['MESS/SHOP.OVL', new Uint8Array(600)], ['MESS/WORDS.DBF', table('ANNA', '1')], ['MESS/WORDS.DBT', memo()],
  ['MESS/ALONE.DBF', table()], ['MESS/LEFT.DBT', memo()], ['MESS/TORN.DBF', table().slice(0, 100)], ['MESS/GOOD.TRP', table()], ['MESS/GOOD.DBT', memo()],
  ['MESS/BAD.TRP', bytes('nothing of a table is left')], ['MESS/BAD.DBT', memo()], ['MESS/REST.OLD', bytes('a table, once')], ['MESS/REST.DBT', memo()],
  ['MESS/SHORT.NTX', new Uint8Array(700)], ['MESS/TWO.DBF', table()], ['MESS/TWO.DBT', memo()], ['MESS/OLD/TWO.DBF', table()], ['MESS/OLD/TWO.DBT', memo()], ['MESS/OLD/ONE.DBF', table()],
];
const FOLDERS: [name: string, files: () => Files, start?: string][] = [
  ['sccv', () => real('sccv')], ['fluxo', () => real('fluxo')], ['alankar', () => real('alankar')], ['camera3', () => real('camera3')], ['dhpos', () => real('dhpos'), 'POS.EXE'], ['a folder with every trouble', mess],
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
/** Sentences that say that something is wrong, not there, or as it should be. */
const RESTS = ['damaged', 'maybe', 'cut', 'noMemo', 'noTable', 'some', 'other', 'broken', 'none', 'lacks', 'changed', 'same'];
/** These need the other file too: where two stand, or what stands beside a rest of a table. */
const BOTH = ['twins', 'twice', 'maybe'];

/** What is wrong with this answer, next to the one for the whole folder. */
function faults(whole: Finding[], part: Finding[], not: ReadonlyMap<string, How>): string[] {
  // Only these two tell that BAD.TRP was a table once. With one away and the other not even on the list, nobody can know it.
  const noClue = not.has('MESS/GOOD.TRP') && not.get('MESS/BAD.DBT') === 'cut' ? 'BAD.TRP' : '';
  const all = new Set(each(whole).map(key));
  const here = each(part);
  const has = new Set(here.map(key));
  const open = new Set(here.filter((s) => s.when === 'unchecked').map((s) => s.what));
  const gone = new Set([...not.keys()].map((path) => path.split('/').slice(1).join('/')));
  return [
    ...here.filter((s) => RESTS.includes(s.when) && !all.has(key(s))).map((s) => `made up: ${key(s)}`),
    // It stays, or it is named as not checked.
    ...each(whole).filter((s) => s.file && !['same', 'pick', 'none'].includes(s.when) && !BOTH.includes(s.when) && !gone.has(s.file) && s.file !== noClue && !has.has(key(s)) && !open.has(s.what)).map((s) => `lost: ${key(s)}`),
    ...part.filter((f) => f.when === 'unread' && !f.values?.what).map(() => 'unread without a name'),
  ];
}

describe.each(FOLDERS)('%s', (_, make, start) => {
  it('one file is locked, late or not on the list', async () => {
    const files = make();
    const whole = await say(some(files, new Map()), start);
    const wrong: string[] = [];
    let n = 0;
    for (const [path] of files) for (const how of ['unread', 'late', 'cut'] as const) {
      const not = new Map([[path, how]]);
      if (path.endsWith(`/${start}`) && how === 'cut') continue;
      const part = await say(some(files, not), start);
      n++;
      wrong.push(...faults(whole, part, not).map((w) => `${path} ${how}: ${w}`));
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
        wrong.push(...faults(full, part, not).map((w) => `${a} ${x}, ${b} ${y}, ${pick}: ${w}`));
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
  const said = new Set(each(await say(some(mess(), new Map()))).map((s) => s.when));
  for (const when of ['damaged', 'maybe', 'cut', 'noMemo', 'noTable', 'broken', 'twins', 'opened']) expect(said, when).toContain(when);
});
it('H2: a healthy table whose memo file is locked is not damaged, and not opened either', async () => {
  const pair: Files = [['S/WORDS.DBF', table('ANNA', '1')], ['S/WORDS.DBT', memo()]];
  expect(each(await say(some(pair, new Map()))).map(key)).toContain('files opened WORDS.DBF');
  const shut = each(await say(some(pair, new Map([['S/WORDS.DBT', 'unread' as const]])))).filter((s) => s.point === 'files').map(key);
  expect(shut).toEqual(['files unchecked WORDS.DBF', 'files unread WORDS.DBT']);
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
it('a long text in a form that the checker cannot judge is no damage', async () => {
  const other = memo();
  // So begins a text of dBASE IV.
  other.set([0xff, 0xff, 8, 0, 20, 0, 0, 0], 512);
  const plain = table('ANNA', '1');
  plain[0] = 0x03;
  for (const pair of [[['S/WORDS.DBF', table('ANNA', '1')], ['S/WORDS.DBT', other]], [['S/WORDS.DBF', plain], ['S/WORDS.DBT', memo()]]] satisfies Files[])
    expect(each(await say(some(pair, new Map()))).filter((s) => s.point === 'files').map(key)).toEqual(['files some WORDS.DBF', 'files other ']);
});
describe('what a sentence rests on', () => {
  const files = async (list: Files, ...cut: string[]) => each(about(await examine(await readAll([...some(list, new Map()), ...cut.map((path) => ({ path, cut: true as const }))], 100), rules, checker, KNOWN))).map(key);
  const deep: Files = [['S/SHOP.EXE', exe()], ['S/OLD/DEEP/A.DBF', table()]];
  it.each(['S', 'S/OLD', 'S/OLD/DEEP'])('a folder that stands under one that broke off is not whole either: %s', async (cut) => {
    expect(await files(deep)).toContain('files noMemo OLD/DEEP/A.DBF');
    const got = await files(deep, cut);
    expect(got).toContain('files unchecked OLD/DEEP/A.DBF');
    expect(got.join()).not.toContain('noMemo');
  });
  it('a rest of a table: the one with the same last part can stand in any folder', async () => {
    const rest: Files = [['S/SHOP.EXE', exe()], ['S/A/REST.OLD', bytes('a table, once')], ['S/A/REST.DBT', memo()]];
    expect(await files(rest)).toContain('files maybe A/REST.OLD');
    expect(await files(rest, 'S/B')).toContain('files unchecked A/REST.OLD');
  });
  it('a rest of a table of which both signs are locked is named as not checked', async () => {
    const got = each(await say(some(mess(), new Map([['MESS/GOOD.TRP', 'unread'], ['MESS/BAD.DBT', 'unread']])))).map(key);
    expect(got).toContain('files unchecked BAD.TRP');
  });
  it('the same as ours needs the whole list, for there can be a second file with one of these names', async () => {
    expect(await files(real('sccv'))).toContain('known same S.C.C.V.');
    const got = await files(real('sccv'), 'SCCV');
    expect(got).toContain('known unchecked S.C.C.V.');
    expect(got.join()).not.toContain('known same');
  });
});
it('a folder of which nothing could be opened keeps its names', async () => {
  const files: Files = [['S/SHOP.EXE', exe()], ['S/A.DBF', table()]];
  const got = await say(some(files, new Map([['S/SHOP.EXE', 'unread'], ['S/A.DBF', 'late']])));
  expect(each(got).map(key)).toEqual(['files unread A.DBF', 'files unread SHOP.EXE', 'system unread SHOP.EXE']);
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
  const entry = (fullPath: string, b: Uint8Array) => ({ isFile: true, isDirectory: false, fullPath, file: (done: (f: File) => void) => { done({ size: b.length, arrayBuffer: () => Promise.resolve(b.buffer as ArrayBuffer) } as unknown as File); } }) as unknown as FileSystemEntry;
  /** Gives these groups, and then an end, a fault, or nothing for ever. */
  const folder = (fullPath: string, groups: FileSystemEntry[][], then: 'end' | 'fault' | 'stuck') => ({ isFile: false, isDirectory: true, fullPath, createReader: () => {
    const left = [...groups];
    return { readEntries: (done: (e: FileSystemEntry[]) => void, fail: (e: Error) => void) => { const more = left.shift(); if (more) done(more); else if (then === 'end') done([]); else if (then === 'fault') fail(new Error('the disk is gone')); } };
  } }) as unknown as FileSystemEntry;
  const fluxo = () => real('fluxo').map(([path, b]) => entry(`/${path}`, b));
  const without = () => fluxo().filter((e) => !e.fullPath.endsWith('HISTORIC.DBF'));
  const read = async (...entries: FileSystemEntry[]) => {
    const got = await (walk as (e: FileSystemEntry[], gone: () => boolean, ms: number) => ReturnType<typeof walk>)(entries, () => false, 60);
    if (typeof got === 'string') throw new Error(got);
    return each(await say(got)).map(key);
  };
  it.each(['fault', 'stuck'] as const)('%s: what is not on it is not missing, and what was read stays', async (then) => {
    const got = await read(folder('/FLUXO', [without()], then));
    expect(got.filter((s) => /lacks|same/.test(s))).toEqual([]);
    expect(got).toContain('known unchecked HISTORIC.DBF');
    expect(got).toContain('files unread FLUXO/');
    expect(got).toContain('files damaged IMPRESS.DBF');
    expect(got).toContain('system dos FCAIXA.EXE');
    // With its list whole, the same folder does lack it.
    expect(await read(folder('/FLUXO', [without()], 'end'))).toContain('known lacks HISTORIC.DBF');
  });
  it('a stuck folder inside takes nothing from the one around it', async () => {
    const got = await read(folder('/FLUXO', [[folder('/FLUXO/OLD', [], 'stuck'), ...fluxo()]], 'end'));
    expect(got).toContain('known same Fluxo de Caixa');
    expect(got).toContain('files unread OLD/');
  });
  it('a file that the disk never hands over is named, and the rest is read', async () => {
    const shut = { isFile: true, isDirectory: false, fullPath: '/FLUXO/HISTORIC.DBF', file: () => { /* nothing for ever */ } } as unknown as FileSystemEntry;
    const got = await read(folder('/FLUXO', [[shut, ...without()]], 'end'));
    expect(got).toContain('files unread HISTORIC.DBF');
    expect(got).toContain('files damaged IMPRESS.DBF');
  });
});
