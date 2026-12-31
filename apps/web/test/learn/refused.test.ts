// @vitest-environment node
// A bad record is refused only when its box, or our check of the file, said no to the wrong value. The program here is drawn by the test.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { Copy, KEYS, Stuck, type Plan } from '../../src/learn/copy';
import { badOf, Learner } from '../../src/learn/learner';
import type { Emulator, Screen } from '../../src/learn/emulator';
import { loadRules, type Frame, type Rules } from '../../src/learn/rules';

let rules: Rules;
beforeAll(async () => {
  const wasm = new Uint8Array(gunzipSync(readFileSync(resolve(import.meta.dirname, '../../src/learn/rules/watch_bg.wasm.pack'))));
  rules = await loadRules(await WebAssembly.compile(wasm));
});

const NAME = { key: 'name', at: [3, 12, 10] as [number, number, number] };
const CODE = { key: 'code', at: [5, 12, 5] as [number, number, number] };
const rule = (key: string, at: [number, number, number]) => ({ key, screen: 'main', at, column: 'X', maxBytes: at[2], letters: 'as_typed' as const, required: false, readBack: 'trimmed' as const });
const plan: Plan = { menu: [], boxes: [NAME, CODE].map((b) => ({ ...b, rule: rule(b.key, b.at) })), kept: [], endKeys: [], answers: [], leaveKeys: [] };

/** An old program with two boxes. `takes`: may this letter go into the second box? `leads`: where Enter goes from the first one. */
function program({ takes = () => true, leads = [5, 12], deaf = false }: { takes?: (c: string) => boolean; leads?: [number, number]; deaf?: boolean }) {
  const cells = new Uint8Array(2000).fill(32);
  const write = (r: number, c: number, text: string) => { for (let i = 0; i < text.length; i++) cells[r * 80 + c + i] = text.charCodeAt(i); };
  write(1, 5, 'Customers'); write(3, 5, 'Name:'); write(5, 5, 'Code:');
  let cursor: [number, number] = [3, 12];
  let time = 0;
  let rests = 0;
  const pc = {
    now: () => time, get rests() { return rests; }, waiting: () => (deaf && cursor[0] === 5 ? 1 : 0), disk: () => '',
    sleep: (ms: number) => { time += ms; rests += ms; return Promise.resolve(); },
    screen: (): Screen => ({ mode: 3, cells: cells.slice(), colours: new Uint8Array(2000).fill(7), cursor: [...cursor] }),
    press: (letter: number) => {
      const c = String.fromCharCode(letter);
      if (letter === 13) cursor = cursor[0] === 3 ? leads : [23, 0];
      else if (cursor[0] === 3 || (cursor[0] === 5 && takes(c))) { write(...cursor, c); cursor = [cursor[0], cursor[1] + 1]; }
    },
  };
  return pc as unknown as Emulator;
}
/** Types the record, and asks the rules about it as the learner does. */
async function bad(how: Parameters<typeof program>[0], code: string, said = { row: null as number | null, rows: 0, unread: false, differences: [] as { field: string; kind: string }[] }) {
  const c = new Copy(program(how), rules, { given: { lines: [], table: 'cp437', keyboard: 'us', language: 'en', menu: [] }, idle: [], seed: 1, home: 'book', told: [] }, () => {});
  let stop;
  try { await c.fill(plan, { name: 'SAMPLE', code }); }
  catch (error) { if (!(error instanceof Stuck)) throw error; stop = { why: error.message, byBox: error.byBox, box: c.atBox }; }
  return { stop, ...rules.ask('refusal', { bad: badOf('code', { stop, sent: c.sent }, said as never) }) };
}

describe('a bad record in the browser', () => {
  it('is no refusal when the cursor never came to its box', async () => {
    const got = await bad({ leads: [20, 40] }, 'ABCDE');
    expect(got.stop?.why).toContain('never came');
    expect(got).toMatchObject({ refused: false, how: 'the wrong value was never typed into its box' });
  });
  it('is no refusal when the program stopped taking keys', async () => {
    const got = await bad({ deaf: true }, 'ABCDE');
    expect(got.stop?.why).toContain('does not take keys');
    expect(got.refused).toBe(false);
  });
  it('is a refusal when the box takes no letter of it', async () => {
    expect(await bad({ takes: (c) => /\d/.test(c) }, 'ABCDE')).toMatchObject({ refused: true, how: 'its box did not take letter 1 of 5' });
    expect(await bad({ takes: (c) => c !== 'C' }, 'ABCDE')).toMatchObject({ refused: true, how: 'its box did not take letter 3 of 5' });
  });
  it('is judged by the file when all of it went in', async () => {
    const said = { row: null, rows: 0, unread: false, differences: [] };
    expect(await bad({}, 'ABCDE', said)).toMatchObject({ stop: undefined, refused: true });
    expect((await bad({}, 'ABCDE', { ...said, unread: true })).refused).toBe(false);
    expect((await bad({}, 'ABCDE', { ...said, rows: 1 })).refused).toBe(false);
    expect((await bad({}, 'ABCDE', { ...said, rows: 1, differences: [{ field: 'name', kind: 'wrong' }] })).refused, 'another box').toBe(false);
    expect((await bad({}, 'ABCDE', { ...said, rows: 1, differences: [{ field: 'code', kind: 'wrong' }] })).refused).toBe(true);
  });
  it('is no refusal without what the copy says about it', () => {
    const said = { rows: 0, unread: false, differences: [] } as never;
    expect(rules.ask('refusal', { bad: badOf('code', { stop: { why: 'x' }, sent: {} }, said) }).refused).toBe(false);
    expect(rules.ask('refusal', { bad: badOf('code', { sent: { name: { sent: 5, took: 5, of: 5 } } }, said) }).refused).toBe(false);
  });
});

/** The last step of the learner with ten good records. Only what became of the bad one differs. */
async function verdict(made: object, said: object) {
  const none = { saved: false, why: 'no new record', key: null, shownAt: null, row: null, rows: 0, unread: false, differences: [] };
  const told: { t: string; part?: string; ok?: boolean; why?: string }[] = [];
  const learner = Object.assign(Object.create(Learner.prototype) as object, {
    open: [], tell: (x: { t: string }) => told.push(x), stage() {}, mapPlan: () => plan, keep: (files: string) => Promise.resolve(files),
    record: (seed: number) => Promise.resolve({ name: `S${seed}`, code: '1' }),
    badRecord: () => Promise.resolve({ values: { name: 'S16', code: 'ABCDE' }, what: 'letters', box: 'code' }),
    run: ({ values }: { values: { code: string } }) => Promise.resolve(values.code === 'ABCDE' ? { files: 'bad', ...made } : { files: 'good', got: {} }),
    reopen: () => Promise.resolve({ got: { frame: null } }),
    judge: { forget() {}, ask: (op: 'saved' | 'publish', q: { after: string }) => Promise.resolve(op === 'saved' ? (q.after === 'bad' ? { ...none, ...said } : { ...none, saved: true, shownAt: 0, rows: 1 }) : rules.ask(op, q as never)) },
  }) as unknown as { test(built: object): Promise<{ verdict: { published: boolean; why: string[] } }> };
  return { ...(await learner.test({ map: {}, form: {} })).verdict, told: told.find((x) => x.part === 'bad') };
}

describe('the learner publishes', () => {
  const sent = { code: { sent: 5, took: 0, of: 5 } };
  it('after a real no to the bad record', async () => {
    expect(await verdict({ sent, stop: { why: 'x', box: 'code', byBox: true } }, {})).toMatchObject({ published: true, told: { ok: true, why: 'its box did not take letter 1 of 5' } });
  });
  it('nothing after a bad record that only got stuck', async () => {
    for (const [made, said] of [
      [{ sent: {}, stop: { why: 'the cursor never came to 2 boxes' } }, {}],
      [{ sent, stop: { why: 'waited for "OK"' } }, {}],
      [{ sent, stop: { why: 'the program does not take keys', box: 'code', byBox: false } }, {}],
      [{ sent: { code: { sent: 5, took: 5, of: 5 } }, got: {} }, { unread: true }],
    ] as const) {
      const got = await verdict(made, said);
      expect(got, JSON.stringify(made)).toMatchObject({ published: false, why: ['0 of 1 bad records were refused or flagged'], told: { ok: false } });
    }
  });
});

it('every key that this page can send is stopped by a dangerous word beside it', () => {
  const screen = (line: string): Frame => ({ rows: 25, cursor: [3, 5], cells: Buffer.from(line.padEnd(2000), 'latin1').toString('hex'), colours: '07'.repeat(2000) });
  const shown = (key: string) => key.replace('Ctrl', 'Ctrl-').replace('Page', 'Page ');
  const may = (key: string, line: string) => rules.ask('may', { frame: screen(line), table: 'cp437', press: { key } });
  expect(Object.keys(KEYS).length).toBeGreaterThan(20);
  for (const key of Object.keys(KEYS)) {
    for (const way of [`${shown(key)}=Delete`, `<${shown(key)}> Delete`, `Delete <${shown(key)}>`, `Delete<${shown(key)}>`]) expect(may(key, way), way).not.toBeNull();
    expect(may(key, `${shown(key)}=Search`), key).toBeNull();
  }
});
