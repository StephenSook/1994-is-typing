// @vitest-environment node
// Which key goes in, and when a copy ends. The program here is drawn by the test, the hands and the rules are the real ones.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { Copy, hashes, KEYS, Stuck, type Given, type Plan } from '../../src/learn/copy';
import type { Emulator, Screen } from '../../src/learn/emulator';
import { Learner } from '../../src/learn/learner';
import { loadRules, type Files, type Frame, type Hashes, type No, type Rules } from '../../src/learn/rules';

const here = (path: string) => readFileSync(resolve(import.meta.dirname, '../../', path));
let real: Rules;
/** The real rules, with a person who allows every key. What no person can allow stays out. */
let rules: Rules;
beforeAll(async () => { real = await loadRules(new Uint8Array(gunzipSync(here('src/learn/rules/watch_bg.wasm.pack'))));
  rules = { ...real, ask: (op, q) => { const got = real.ask(op, q); return (op === 'may' && (got as No | null)?.kind === 'allow' ? null : got) as typeof got; } };
});

type At = [number, number, number];
const rule = (key: string, at: At, column: string) => ({ key, screen: 'main', at, column, maxBytes: at[2], letters: 'as_typed' as const, required: false, readBack: 'trimmed' as const });
const BOXES = [rule('name', [3, 12, 10], 'NAME'), rule('code', [5, 12, 5], 'CODE')];
const plan: Plan = { menu: [], boxes: BOXES.map((b) => ({ key: b.key, at: b.at, rule: b })), kept: [], endKeys: [{ press: { key: 'F10' } }], answers: [], leaveKeys: [] };

/** A dBase file with these rows. */
function table(rows: string[][]): Uint8Array {
  const text = (words: string, size: number) => Array.from({ length: size }, (_, i) => words.charCodeAt(i) || 32);
  const field = (name: string, size: number) => [...Array.from({ length: 11 }, (_, i) => name.charCodeAt(i) || 0), 67, 0, 0, 0, 0, size, ...Array<number>(15).fill(0)];
  return new Uint8Array([3, 95, 1, 1, rows.length, 0, 0, 0, 97, 0, 16, 0, ...Array<number>(20).fill(0), ...field('NAME', 10), ...field('CODE', 5), 13, ...rows.flatMap(([a, b]) => [32, ...text(a!, 10), ...text(b!, 5)]), 26]);
}
const OLD = [['Oldest', '7']];

interface How {
  /** Does the second box take this letter? */ takes?: (c: string) => boolean;
  /** where Enter goes from the first box */ leads?: [number, number];
  /** it takes no keys in the second box */ deaf?: boolean;
  /** the rows after the last Enter */ saves?: (name: string, code: string) => string[][];
  /** it clears the form after a save */ clears?: boolean;
  /** the file is broken after the run */ breaks?: boolean;
  /** what it draws while it still has a key waiting, before that key goes on */ draws?: string;
}
function program({ takes = () => true, leads = [5, 12], deaf = false, saves, clears = false, breaks = false, draws }: How) {
  const cells = new Uint8Array(2000).fill(32);
  const colours = new Uint8Array(2000).fill(7);
  for (const { at: [r, c, n] } of BOXES) colours.fill(0x70, r * 80 + c, r * 80 + c + n);
  const write = (r: number, c: number, text: string) => { for (let i = 0; i < text.length; i++) cells[r * 80 + c + i] = text.charCodeAt(i); };
  const read = ([r, c, n]: At) => String.fromCharCode(...cells.subarray(r * 80 + c, r * 80 + c + n)).trim();
  write(1, 5, 'Customers'); write(3, 5, 'Name:'); write(5, 5, 'Code:');
  let cursor: [number, number] = [3, 12];
  let time = 0;
  let rests = 0;
  let rows = OLD;
  let slow = draws ? 3 : 0;
  const pressed: [letter: number, on: string][] = [];
  const pc = {
    found: true, now: () => time, get rests() { return rests; }, disk: () => '',
    waiting: () => {
      if (draws && cursor[1] === 14 && slow) { if (!--slow) write(20, 5, draws); return 1; }
      return deaf && cursor[0] === 5 ? 1 : 0;
    },
    sleep: (ms: number) => { time += ms; rests += ms; return Promise.resolve(); },
    screen: (): Screen => ({ mode: 3, cells: cells.slice(), colours: colours.slice(), cursor: [...cursor] }),
    press: (letter: number) => {
      const c = String.fromCharCode(letter);
      pressed.push([letter, String.fromCharCode(...cells)]);
      if (letter === 13 && cursor[0] === 3) cursor = leads;
      else if (letter === 13) {
        if (saves) rows = saves(read([3, 12, 10]), read([5, 12, 5]));
        if (clears) { write(3, 12, ' '.repeat(10)); write(5, 12, ' '.repeat(5)); }
        cursor = clears ? [3, 12] : [23, 0];
      } else if (letter && (cursor[0] === 3 || (cursor[0] === 5 && takes(c)))) { write(...cursor, c); cursor = [cursor[0], cursor[1] + 1]; }
    },
  };
  return { pc: pc as unknown as Emulator, pressed, files: (): Files => [['A.DBF', breaks ? new Uint8Array([1, 2, 3]) : table(rows)]] };
}
const given: Given = { lines: [], table: 'cp437', keyboard: 'us', language: 'en', menu: [], day: '01-01-2027', yes: [], answers: [] };
/** A copy on its open form. */
async function copy(pc: Emulator, by = rules) {
  const c = new Copy(Object.assign(pc, { find: () => true }), by, { given, idle: [], seed: 1, home: 'book', visits: [] }, [['A.DBF', table(OLD)]], () => {});
  await c.open(plan);
  return c;
}

describe('a key in the browser', () => {
  it('goes in only on the screen that the rule saw, also when it had to wait', async () => {
    const p = program({ draws: 'Delete all' });
    const c = await copy(p.pc);
    await expect(c.fill(plan, { name: 'SAMPLE', code: '1' })).rejects.toThrow('stays out');
    expect(p.pressed.map(([letter]) => String.fromCharCode(letter)).join('')).toBe('SA');
    expect(p.pressed.filter(([, on]) => on.includes('Delete'))).toEqual([]);
  });
  it('is a letter of a box only inside its columns', async () => {
    const p = program({});
    await expect((await copy(p.pc)).fill({ ...plan, boxes: [{ key: 'name', at: [3, 12, 3] }] }, { name: 'SAMPLE' })).rejects.toThrow();
    expect(p.pressed.map(([letter]) => letter).filter((l) => l !== 13).length).toBeLessThanOrEqual(3);
  });
  it('needs a yes when it is no letter of a proven box and no arrow', async () => {
    const p = program({});
    await expect((await copy(p.pc, real)).fill(plan, { name: 'SAMPLE', code: '1' })).rejects.toThrow('Enter stays out: nobody allowed this key on this screen');
    expect(p.pressed.map(([letter]) => String.fromCharCode(letter)).join('')).toBe('SAMPLE');
  });
  it('is let in by a yes for exactly this screen, whatever we typed into the box', async () => {
    const at = async (name: string, by: Given['yes']) => {
      const p = program({});
      let open = '';
      const ask: Rules = { ...real, ask: (op, q) => { const got = real.ask(op, op === 'may' ? { ...q, around: { ...(q as { around: object }).around, yes: by } } as never : q); const no = op === 'may' && got as No | null; if (no && no.kind === 'allow') open ||= no.why.screen; return got; } };
      await (await copy(p.pc, ask)).fill(plan, { name, code: '1' }).catch(() => {});
      return { open, enters: p.pressed.filter(([l]) => l === 13).length };
    };
    const { open, enters } = await at('SAMPLE', []);
    expect([open.length, enters]).toEqual([32, 0]);
    expect((await at('OTHER', [{ screen: open, key: 'Enter' }])).enters).toBeGreaterThan(0);
    expect((await at('OTHER', [{ screen: open, key: 'End' }])).enters).toBe(0);
    expect((await at('OTHER', [{ screen: open.replace(/^./, (c) => (c === '0' ? '1' : '0')), key: 'Enter' }])).enters).toBe(0);
  });
});

/** The learner presses no other key by itself, whatever stands on the screen. */
it('only the keys that move the cursor are free', () => {
  const screen = (line: string): Frame => ({ rows: 25, cursor: [3, 5], cells: Buffer.from(line.padEnd(2000), 'latin1').toString('hex'), colours: '07'.repeat(2000) });
  const free = (line: string) => Object.keys(KEYS).filter((key) => !real.ask('may', { frame: screen(line), table: 'cp437', press: { key } }));
  expect(Object.keys(KEYS).length).toBeGreaterThan(20);
  for (const line of ['2.  Delete all', 'F1=Help  Search <Enter>', '']) expect(free(line), line).toEqual(['Up', 'Down', 'Left', 'Right']);
});

/** A copy that only looks for a saved record. `holds`: what the file holds at each look, the last one for good. */
async function looks(visits: Hashes[], ...holds: number[]) {
  const p = program({});
  const now = (): Files => [['A.DBF', new Uint8Array([holds.length > 1 ? holds.shift()! : holds[0]!])]];
  const c = new Copy(Object.assign(p.pc, { find: () => true, files: now, disk: () => String(holds[0]) }), rules, { given, idle: [], seed: 1, home: 'book', visits }, [['A.DBF', new Uint8Array([0])]], () => {});
  return c.reopen(plan, undefined, {});
}
it('a copy that only looks ends at every change that an empty visit does not make, byte for byte', async () => {
  const visit = await hashes([['A.DBF', new Uint8Array([7])]]);
  await expect(looks([], 0)).resolves.toHaveProperty('last');
  await expect(looks([visit], 7)).resolves.toHaveProperty('last');
  await expect(looks([], 7), 'red before: the first look did not count').rejects.toThrow('a file changed');
  await expect(looks([visit], 8), 'red before: the name of the file was enough').rejects.toThrow('a file changed');
});

it('an index that each start builds again is compared on the same files', async () => {
  const left = (...bytes: number[]) => hashes(bytes.map((b, n) => [`${'AB'[n]!}.DBF`, new Uint8Array([b])] as [string, Uint8Array]));
  const after = async (leaves: number) => {
    const ran: string[] = [];
    const run = async (job: { op: string }, _: unknown, files: unknown, visits: Hashes[]) => {
      ran.push(job.op);
      expect(files).toBe('after the save');
      return job.op === 'visit' ? { got: { files: [await left(8), await left(6)] } } : looks(visits, leaves);
    };
    const me = Object.assign(Object.create(Learner.prototype) as object, { setup: { visits: [await left(7)] }, rewrites: true, run, mapPlan: () => plan });
    const map = { openRow: { by: 'key', keys: [] }, boxes: [], keyColumn: 'A' };
    const got = await (me as unknown as { reopen(...a: unknown[]): Promise<unknown> }).reopen(map, {}, 'after the save', {});
    expect(ran).toEqual(['visit', 'reopen']);
    return got;
  };
  await expect(after(8), 'red before: the control came from the files before the save').resolves.toHaveProperty('last');
  await expect(after(6), 'red before: only the end of the control counted').resolves.toHaveProperty('last');
  await expect(after(9), 'the look changed something else').rejects.toThrow('a file changed');
});

it.each([[20, 'Print it (Y/N)?', 'Erase it (Y/N)?', 'Print it (Y/N)?'], [18, 'Print all records', 'Erase all records', 'Proceed (Y/N)?']] as const)('an answer of a person goes to no other screen: row %i, %s', async (row, first, other, asks) => {
  const answers = [{ whenShown: asks, press: [{ text: 'Y' }] }];
  /** A person who reads the whole screen and says yes only while the first words stand there. */
  const reads: Rules = { ...real, ask: (op, q) => { const got = real.ask(op, q); return (op === 'may' && (got as No | null)?.kind === 'allow' && Buffer.from((q as { frame: Frame }).frame.cells, 'hex').includes(first) ? null : got) as typeof got; } };
  const sent = async (after: number) => {
    const p = program({});
    let seen = 0;
    let words = '';
    const { screen } = p.pc;
    const s = (): Screen => { const f = screen(); if (words) { const text = seen++ < after ? first : other; for (const [r, line] of [[20, asks], [row, text]] as const) for (let i = 0; i < line.length; i++) f.cells[r * 80 + 5 + i] = line.charCodeAt(i); f.cursor = [20, 5 + asks.length + 1]; } return f; };
    const on: string[] = [];
    const press = (letter: number) => { on.push(`${String.fromCharCode(letter)} ${seen <= after ? first : other}`); words = ''; };
    const c = new Copy(Object.assign(p.pc, { find: () => true, screen: s, press }), reads, { given: { ...given, answers: [{ question: asks, answer: 'Y' }] }, idle: [], seed: 1, home: 'book', visits: [] }, [], () => {});
    await c.open(plan);
    words = asks;
    await c.save({ ...plan, endKeys: [], answers }, false).catch((error: unknown) => { if (!(error instanceof Stuck)) throw error; });
    return on;
  };
  expect(await sent(1000)).toContain(`Y ${first}`);
  for (let after = 1; after < 40; after++) expect((await sent(after)).filter((k) => k.endsWith(other)), `look ${after}`).toEqual([]);
});

/** Red before: Enter went in also when the program showed the whole record with its last letter. That Enter can open another record. */
it.each([['40519', 0], ['7', 1]] as const)('no Enter goes in behind a record that stands there already: %s', async (shows, enters) => {
  const p = program({});
  const { screen } = p.pc;
  const seen = (): Screen => { const f = screen(); if (String.fromCharCode(...f.cells.subarray(252, 258)) === 'Marlin') for (let i = 0; i < shows.length; i++) f.cells[5 * 80 + 12 + i] = shows.charCodeAt(i); return f; };
  const c = new Copy(Object.assign(p.pc, { find: () => true, screen: seen, files: () => [], disk: () => '' }), rules, { given, idle: [], seed: 1, home: 'book', visits: [] }, [], () => {});
  await c.reopen({ ...plan, opened: (await copy(program({}).pc)).form! }, 'name', { name: 'Marlin', code: '40519' });
  expect(p.pressed.filter(([l]) => l === 13).length).toBe(enters);
});

/** Red before: a copy that a window stopped in the middle gave its boxes as the whole form. */
it('a copy that stopped in the middle is no walk through the form', async () => {
  real.keep('book', 'cp437', [['A.DBF', table(OLD)]]);
  const c = await copy(program({ deaf: true }).pc);
  const got = await c.walk({ known: [], broke: [] });
  expect([got.broken, got.trail.length]).toEqual([true, 1]);
  const box = (row: number) => ({ kind: 'box', at: [row, 12, 5], keys: [], words: null });
  let runs = 0;
  const run = () => { runs++; return Promise.resolve({ got: { known: [], broke: [], end: 'a window came over the form, and this page does not read one', broken: true, form: null, trail: [box(3), box(5), { ...box(6), kind: 'question' }] } }); };
  const me = Object.assign(Object.create(Learner.prototype) as object, { tell() {}, given, menu: [], run });
  await expect((me as unknown as { walk(): Promise<void> }).walk()).rejects.toThrow('a window came over the form');
  expect(runs).toBe(8);
});

/** The ten records are counted, and nothing else is said about them. */
it('a record that stopped counts as not typed, and one that the file does not hold counts as not found', async () => {
  const told: unknown[] = [];
  const looked: string[] = [];
  const me = Object.assign(Object.create(Learner.prototype) as object, {
    stage() {}, tell: (e: unknown) => told.push(e), mapPlan: () => plan, keep: (f: unknown) => f, record: (n: number) => Promise.resolve({ name: String(n) }),
    judge: { ask: (_: string, { typed }: { typed: Record<string, string> }) => Promise.resolve(typed.name === '12' ? 'other bytes' : null), forget() {} },
    run: ({ values }: { values: Record<string, string> }) => Promise.resolve({ files: values.name, ...(values.name === '11' && { stop: { why: 'a window' } }) }),
    reopen: (_: unknown, values: Record<string, string>) => { looked.push(values.name!); return Promise.resolve({}); },
  });
  await (me as unknown as { ten(b: object): Promise<unknown> }).ten({ map: {}, form: {} });
  expect(told.slice(0, 3)).toEqual([{ t: 'try', typed: false, found: false, why: 'a window' }, { t: 'try', typed: true, found: false, why: 'other bytes' }, { t: 'try', typed: true, found: true, why: undefined }]);
  expect(told.slice(3)).toEqual([...Array.from({ length: 7 }, () => ({ t: 'try', typed: true, found: true, why: undefined })), { t: 'end', map: {}, form: {} }]);
  expect(looked).toHaveLength(9);
});

/** Red before: a key that a person gave for the menu went in by itself on every screen that the rules did not take for a question. */
it.each(['Erase all records?', 'Erase all records? Y/N', 'Proceed (Y/N)?', '1. Customers'])('a key given in advance needs its own yes on its screen: %s', async (words) => {
  const send = async (yes: Given['yes']) => {
    const p = program({});
    const { screen } = p.pc;
    const s = (): Screen => { const f = screen(); f.colours.fill(7); for (let i = 0; i < words.length; i++) f.cells[10 * 80 + 5 + i] = words.charCodeAt(i); f.cursor = [10, 40]; return f; };
    const c = new Copy(Object.assign(p.pc, { find: () => true, screen: s }), real, { given: { ...given, yes }, idle: [], seed: 1, home: 'book', visits: [] }, [], () => {});
    const no = await c.open({ ...plan, menu: [{ press: { text: 'Y' } }] }).then(() => undefined, (error: { no?: No }) => error.no);
    return { pressed: p.pressed.length, screen: no?.kind === 'allow' ? no.why.screen : '' };
  };
  const first = await send([]);
  expect([first.pressed, first.screen.length]).toEqual([0, 32]);
  expect((await send([{ screen: first.screen, key: '=Y' }])).pressed).toBe(1);
  expect((await send([{ screen: first.screen, key: '=N' }])).pressed).toBe(0);
});

/** Red before: each change gave the wait its whole time again, so a screen that always moves kept the copy for ever. */
it('a wait for words ends also when the screen never stands still', async () => {
  const p = program({});
  const { screen } = p.pc;
  const s = (): Screen => {
    if (p.pc.now() > 200000) throw new Error('it still waits');
    const f = screen();
    f.cells[20 * 80] = 65 + Math.floor(p.pc.now() / 1000) % 20;
    return f;
  };
  const c = new Copy(Object.assign(p.pc, { find: () => true, screen: s }), rules, { given, idle: [], seed: 1, home: 'book', visits: [] }, [], () => {});
  await expect(c.open({ ...plan, menu: [{ press: { key: 'Enter' }, waitFor: 'Orders' }] })).rejects.toThrow('waited for "Orders"');
});
