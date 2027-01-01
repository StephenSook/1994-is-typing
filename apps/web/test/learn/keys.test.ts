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
const plan: Plan = { menu: [], given: 0, boxes: BOXES.map((b) => ({ key: b.key, at: b.at, rule: b })), kept: [], endKeys: [{ press: { key: 'F10' } }], answers: [], leaveKeys: [] };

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
  return c.reopen(plan, 'last', undefined, undefined);
}
it('a copy that only looks ends at every change that an empty visit does not make, byte for byte', async () => {
  const visit = await hashes([['A.DBF', new Uint8Array([7])]]);
  await expect(looks([], 0)).resolves.toEqual({ typed: false });
  await expect(looks([visit], 7)).resolves.toEqual({ typed: false });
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
    const me = Object.assign(Object.create(Learner.prototype) as object, { setup: { visits: [await left(7)] }, rewrites: true, run, mapPlan: () => plan, keyOf: () => '' });
    const map = { openRow: { by: 'last', keys: [] }, boxes: [], keyColumn: 'A' };
    const got = await (me as unknown as { reopen(...a: unknown[]): Promise<unknown> }).reopen(map, {}, 'after the save', {});
    expect(ran).toEqual(['visit', 'reopen']);
    return got;
  };
  await expect(after(8), 'red before: the control came from the files before the save').resolves.toEqual({ typed: false });
  await expect(after(6), 'red before: only the end of the control counted').resolves.toEqual({ typed: false });
  await expect(after(9), 'the look changed something else').rejects.toThrow('a file changed');
});

it('an answer of a person goes to no other question', async () => {
  const [first, other] = ['Print it (Y/N)?', 'Erase it (Y/N)?'];
  const answers = [{ whenShown: first, press: [{ text: 'Y' }] }];
  const sent = async (after: number) => {
    const p = program({});
    let seen = 0;
    let words = '';
    const { screen } = p.pc;
    const s = (): Screen => { const f = screen(); if (words) { const text = seen++ < after ? first : other; for (let i = 0; i < text.length; i++) f.cells[20 * 80 + 5 + i] = text.charCodeAt(i); f.cursor = [20, 5 + text.length + 1]; } return f; };
    const on: string[] = [];
    const press = (letter: number) => { on.push(`${String.fromCharCode(letter)} ${seen <= after ? first : other}`); words = ''; };
    const c = new Copy(Object.assign(p.pc, { find: () => true, screen: s, press }), real, { given: { ...given, answers: [{ question: first, answer: 'Y' }] }, idle: [], seed: 1, home: 'book', visits: [] }, [], () => {});
    await c.open(plan);
    words = first;
    await c.save({ ...plan, endKeys: [], answers }, false).catch((error: unknown) => { if (!(error instanceof Stuck)) throw error; });
    return on;
  };
  expect(await sent(1000)).toContain(`Y ${first}`);
  for (let after = 1; after < 40; after++) expect((await sent(after)).filter((k) => k.endsWith(other)), `look ${after}`).toEqual([]);
});
