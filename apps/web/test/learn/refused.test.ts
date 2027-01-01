// @vitest-environment node
// What a run proves about a wrong value. The program here is drawn by the test, the hands and the rules are the real ones.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { FormMap } from '@1994/contract';
import { beforeAll, describe, expect, it } from 'vitest';
import { Copy, KEYS, Stuck, type Given, type Plan } from '../../src/learn/copy';
import type { Emulator, Screen } from '../../src/learn/emulator';
import { Learner } from '../../src/learn/learner';
import { loadRules, type Files, type Frame, type No, type Rules, type Run } from '../../src/learn/rules';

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
const map = { ...JSON.parse(here('../../docs/results/learned/sccv/map.json').toString()) as FormMap, boxes: BOXES, maskedCells: [], file: 'A.DBF', keyColumn: 'NAME', endKeys: plan.endKeys, leaveKeys: [], openRow: { by: 'key', keys: [] } } as FormMap;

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
  const c = new Copy(Object.assign(pc, { find: () => true }), by, { given, idle: [], seed: 1, home: 'book', own: [] }, [['A.DBF', table(OLD)]], () => {});
  await c.open(plan);
  return c;
}

/** Types the record, and asks the rules about it as the learner does: with files, screens and keys, and no word of its own. */
async function bad(how: How, code = 'ABCDE') {
  const p = program(how);
  const c = await copy(p.pc);
  let stop: string | undefined;
  try { await c.fill(plan, { name: 'SAMPLE', code }); await c.save(plan, false); }
  catch (error) { if (!(error instanceof Stuck)) throw error; stop = error.message; }
  for (const book of ['book', 'visit']) rules.keep(book, 'cp437', [['A.DBF', table(OLD)]]);
  rules.keep('after', 'cp437', p.files());
  const { fate } = rules.ask('proof', { map, before: 'book', after: 'after', asked: { name: 'SAMPLE', code }, run: c.run, again: null, bad: ['code', 'visit'] });
  return { stop, run: c.run, files: p.files(), fate };
}

describe('a wrong value in the browser', () => {
  it('is refused when it was typed and no file changed', async () => {
    expect(await bad({ takes: (c) => c !== 'C' })).toMatchObject({ fate: 'refused' });
  });
  it('gives no answer when it never went in, or when any file changed', async () => {
    const away = await bad({ leads: [20, 40] });
    expect(away.stop).toContain('never came');
    expect(away.fate).toBe('cannot_say');
    for (const how of [{ saves: (a, b) => [...OLD, [a, b]] }, { saves: (a) => [...OLD, [a, '']] }, { saves: (a) => [[a, '']] }, { breaks: true }] satisfies How[]) { const got = await bad(how, 'ABCD'); expect(got.fate, `${String(how.saves)} ${got.stop}`).toBe('cannot_say'); }
  });
});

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

/** The last step of the learner with ten good records. Only what became of the bad one differs. */
async function verdict(how: How) {
  const { run, stop, files } = await bad(how, 'ABCD');
  const learner = Object.assign(Object.create(Learner.prototype) as object, {
    visit: 'visit', opened: run.last, typed: [{ '3,12,10': 'Anna' }], boxes: BOXES, tell() {}, stage() {}, mapPlan: () => plan, keep: (f: Files | string) => { if (typeof f === 'string') return Promise.resolve(f); rules.keep('after', 'cp437', f); return Promise.resolve('after'); },
    record: (seed: number) => Promise.resolve({ name: `S${seed}`, code: '1' }),
    badRecord: () => Promise.resolve({ values: { name: 'SAMPLE', code: 'ABCD' }, box: 'code' }),
    run: ({ values }: { values: { code: string } }) => Promise.resolve(values.code === 'ABCD' ? { files, run, ...(stop && { stop: { why: stop } }) } : { files: 'good', got: {}, run: { steps: [], last: null } satisfies Run }),
    reopen: () => Promise.resolve({ got: { typed: true }, run: { steps: [], last: null } }),
    judge: { forget() {}, ask: (op: 'proof' | 'publish' | 'digest', q: { after: string }) => Promise.resolve(op === 'proof' && q.after === 'good' ? { state: 'saved', openedAgain: true, why: null, fate: null } : rules.ask(op, { ...q, ...(op === 'proof' && { map }) } as never)) },
  }) as unknown as { test(built: object): Promise<{ verdict: { published: boolean; fate: string } }> };
  return (await learner.test({ map: {}, form: {} })).verdict;
}

it('what becomes of the wrong value is told, and decides nothing', async () => {
  expect(await verdict({ takes: (c) => /\d/.test(c) })).toMatchObject({ published: true, fate: 'refused' });
  for (const how of [{ leads: [20, 40] }, { deaf: true }, { saves: (a, b) => [...OLD, [a, b]], clears: true }, { breaks: true }] satisfies How[]) expect(await verdict(how), JSON.stringify(how)).toMatchObject({ published: true, fate: 'cannot_say' });
});
