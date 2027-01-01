// @vitest-environment node
// What a run proves about a wrong value. The program here is drawn by the test, the hands and the rules are the real ones.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { FormMap } from '@1994/contract';
import { beforeAll, describe, expect, it } from 'vitest';
import { Copy, KEYS, Stuck, type Plan } from '../../src/learn/copy';
import type { Emulator, Screen } from '../../src/learn/emulator';
import { Learner } from '../../src/learn/learner';
import { loadRules, type Files, type Frame, type Rules, type Run } from '../../src/learn/rules';

const here = (path: string) => readFileSync(resolve(import.meta.dirname, '../../', path));
let rules: Rules;
beforeAll(async () => { rules = await loadRules(new Uint8Array(gunzipSync(here('src/learn/rules/watch_bg.wasm.pack')))); });

type At = [number, number, number];
const rule = (key: string, at: At, column: string) => ({ key, screen: 'main', at, column, maxBytes: at[2], letters: 'as_typed' as const, required: false, readBack: 'trimmed' as const });
const BOXES = [rule('name', [3, 12, 10], 'NAME'), rule('code', [5, 12, 5], 'CODE')];
const plan: Plan = { menu: [], boxes: BOXES.map((b) => ({ key: b.key, at: b.at, rule: b })), kept: [], endKeys: [{ press: { key: 'F10' } }], answers: [], leaveKeys: [] };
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
    screen: (): Screen => ({ mode: 3, cells: cells.slice(), colours: new Uint8Array(2000).fill(7), cursor: [...cursor] }),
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
const copy = (pc: Emulator) => new Copy(pc, rules, { given: { lines: [], table: 'cp437', keyboard: 'us', language: 'en', menu: [] }, idle: [], seed: 1, home: 'book', told: [] }, () => {});

/** Types the record, and asks the rules about it as the learner does: with files, screens and keys, and no word of its own. */
async function bad(how: How, code = 'ABCDE') {
  const p = program(how);
  const c = copy(p.pc);
  let stop: string | undefined;
  try { await c.fill(plan, { name: 'SAMPLE', code }); await c.save(plan, false); }
  catch (error) { if (!(error instanceof Stuck)) throw error; stop = error.message; }
  rules.keep('book', 'cp437', [['A.DBF', table(OLD)]]);
  rules.keep('after', 'cp437', p.files());
  const proof = rules.ask('proof', { map, before: 'book', after: 'after', asked: { name: 'SAMPLE', code }, run: c.run, again: null, bad: 'code' });
  return { stop, run: c.run, files: p.files(), ...proof.bad! };
}

describe('a bad record in the browser', () => {
  it('is no refusal when the cursor never came to its box', async () => {
    const got = await bad({ leads: [20, 40] });
    expect(got.stop).toContain('never came');
    expect(got).toMatchObject({ fate: 'cannot_say', how: 'the wrong value was never typed into its box' });
  });
  it('is no refusal when the program stopped taking keys', async () => {
    const got = await bad({ deaf: true });
    expect(got.stop).toContain('does not take keys');
    expect(got.fate).toBe('cannot_say');
  });
  it('is a refusal when the box takes no letter of it', async () => {
    expect(await bad({ takes: (c) => /\d/.test(c) })).toMatchObject({ fate: 'refused', how: 'its box did not take letter 1 of 5' });
    expect(await bad({ takes: (c) => c !== 'C' })).toMatchObject({ fate: 'refused', how: 'its box did not take letter 3 of 5' });
  });
  it('is saved when it stands in the file, also when the program cleared the form and the hands took that for a no', async () => {
    const got = await bad({ saves: (a, b) => [...OLD, [a, b]], clears: true });
    expect(got.stop).toContain('does not show what was typed');
    expect(got.fate).toBe('accepted');
  });
  it('is no refusal when an old row is another one now', async () => {
    expect((await bad({ saves: (a) => [[a, '']] })).fate).toBe('changed');
  });
  it('is no refusal when nobody can read the file', async () => {
    expect((await bad({ takes: (c) => /\d/.test(c), breaks: true })).fate).toBe('cannot_say');
  });
  it('is no clean refusal when an unfinished row stays', async () => {
    expect(await bad({ saves: (a) => [...OLD, [a, '']] })).toMatchObject({ fate: 'unfinished', left: ['NAME'] });
  });
});

describe('a key in the browser', () => {
  it('goes in only on the screen that the rule saw, also when it had to wait', async () => {
    const p = program({ draws: 'Delete all' });
    const c = copy(p.pc);
    await expect(c.fill(plan, { name: 'SAMPLE', code: '1' })).rejects.toThrow('stays out');
    expect(p.pressed.map(([letter]) => String.fromCharCode(letter)).join('')).toBe('SA');
    expect(p.pressed.filter(([, on]) => on.includes('Delete'))).toEqual([]);
  });
  it('is a letter of a box only inside its columns', async () => {
    const p = program({});
    await expect(copy(p.pc).fill({ ...plan, boxes: [{ key: 'name', at: [3, 12, 3] }] }, { name: 'SAMPLE' })).resolves.toBeDefined();
    expect(p.pressed.map(([letter]) => letter).filter((l) => l !== 13)).toEqual([...'SAM'].map((x) => x.charCodeAt(0)));
  });
});

/** The last step of the learner with ten good records. Only what became of the bad one differs. */
async function verdict(how: How, stopped = true) {
  const { run, stop, files } = await bad(how);
  const told: { t: string; part?: string; ok?: boolean; why?: string }[] = [];
  const learner = Object.assign(Object.create(Learner.prototype) as object, {
    open: [], typed: [{ '3,12,10': 'Anna' }], boxes: BOXES, tell: (x: { t: string }) => told.push(x), stage() {}, mapPlan: () => plan, keep: (f: Files | string) => { if (typeof f === 'string') return Promise.resolve(f); rules.keep('after', 'cp437', f); return Promise.resolve('after'); },
    record: (seed: number) => Promise.resolve({ name: `S${seed}`, code: '1' }),
    badRecord: () => Promise.resolve({ values: { name: 'SAMPLE', code: 'ABCDE' }, what: 'letters', box: 'code' }),
    run: ({ values }: { values: { code: string } }) => Promise.resolve(values.code === 'ABCDE' ? { files, run, ...(stopped && stop && { stop: { why: stop } }) } : { files: 'good', got: {}, run: { steps: [], last: null } satisfies Run }),
    reopen: () => Promise.resolve({ got: { typed: true }, run: { steps: [], last: null } }),
    judge: { forget() {}, ask: (op: 'proof' | 'publish' | 'digest', q: { after: string }) => Promise.resolve(op === 'proof' && q.after === 'good' ? { state: 'saved', openedAgain: true, why: null, shownAt: 0, bad: null } : rules.ask(op, { ...q, ...(op === 'proof' && { map }) } as never)) },
  }) as unknown as { test(built: object): Promise<{ verdict: { published: boolean; why: string[] } }> };
  return { ...(await learner.test({ map: {}, form: {} })).verdict, told: told.find((x) => x.part === 'bad') };
}

describe('the learner publishes', () => {
  it('after a real no to the bad record', async () => {
    expect(await verdict({ takes: (c) => /\d/.test(c) })).toMatchObject({ published: true, told: { ok: true, why: 'its box did not take letter 1 of 5' } });
  });
  it('nothing after a bad record that was saved, or that only got stuck', async () => {
    for (const how of [{ leads: [20, 40] }, { deaf: true }, { saves: (a, b) => [...OLD, [a, b]], clears: true }, { takes: (c) => /\d/.test(c), breaks: true }] satisfies How[]) {
      expect(await verdict(how), JSON.stringify(how)).toMatchObject({ published: false, why: ['0 of 1 bad records were kept out'], told: { ok: false } });
    }
  });
});

it('a dangerous word anywhere on the screen stops every key of this page but the harmless ones', () => {
  const screen = (line: string): Frame => ({ rows: 25, cursor: [3, 5], cells: Buffer.from(line.padEnd(2000), 'latin1').toString('hex'), colours: '07'.repeat(2000) });
  const may = (key: string, line: string) => rules.ask('may', { frame: screen(line), table: 'cp437', press: { key } });
  expect(Object.keys(KEYS).length).toBeGreaterThan(20);
  for (const key of Object.keys(KEYS)) {
    for (const line of ['F1=Help  Delete <Enter>', '2.  Delete all', 'D e l e t e', '[DELETE]']) {
      if (['Esc', 'Up', 'Down', 'Left', 'Right'].includes(key)) expect(may(key, line), `${key} on ${line}`).toBeNull();
      else expect(may(key, line), `${key} on ${line}`).toMatchObject({ kind: 'allow' });
    }
    expect(may(key, 'F1=Help  Search <Enter>'), key).toBeNull();
  }
});
