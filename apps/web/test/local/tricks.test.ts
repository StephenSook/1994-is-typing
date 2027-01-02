// The attacks of "Try to fool it", on the real starting book and against the real checker. Only the old program is a stand-in, and it
// writes real records into the real file. The program itself is attacked in tests/e2e/tests/trick.spec.ts.
import type { LiveEvent } from '@1994/contract';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { attack } from '../../src/local/attacks';
import { bookSha, type Checker } from '../../src/local/checker';
import { openKeep } from '../../src/local/keep';
import type { Files } from '../../src/local/pc.worker';
import { runPractice, type Hand } from '../../src/local/practice';
import { map } from '../../src/local/sccv';
import { openTricks, type Report } from '../../src/local/tricks';
import { book, columns, customers, oldComputers, program, realChecker, shape } from './book';
import { waits } from './waits';

let checker: Checker;
beforeAll(async () => { checker = await realChecker(); });

const ID = '11111111-1111-4111-8111-111111111111';
const ANA = { name: 'Sample, Ana', postcode: '13010000', state: 'SP', group: 'N' };
let n = 0;
/** One practice copy, with everything that it said. `slow` holds the old program in the postcode, so that the power can go there. */
async function open({ slow = false, broken }: { slow?: boolean; broken?: Checker } = {}) {
  const events: LiveEvent[] = [];
  let held = slow;
  const typing = async (say: (key: string) => void) => { say('postcode'); if (held) { held = false; await new Promise((done) => { setTimeout(done, 200); }); } };
  const keep = await openKeep(`tricks ${n++}`);
  let hears: (event: LiveEvent) => void = () => undefined;
  const states = () => events.flatMap((e) => (e.t === 'job' && e.id === ID ? [e.state] : []));
  const { ends, until, heard } = waits(() => states().at(-1));
  const practice = await runPractice({ keep, checker: broken ?? checker, computers: oldComputers(checker, typing), program, book }, { dark: 0, onEvent(event) { events.push(event); hears(event); heard(); } });
  const tricks = openTricks(practice);
  hears = tricks.hears;
  const reports: Report[] = [];
  tricks.face.subscribe(() => { const now = tricks.face.get(); if (now) reports.push(now); heard(); });
  const last = () => reports.at(-1);
  // The copy says so after the book is kept. So then it must stand there.
  const saved = async () => { await ends(ID, 'saved'); expect(practice.stored().has(ID)).toBe(true); };
  const stopped = () => until(ID, 'the attack is stopped', () => last()?.state === 'stopped');
  return { practice, tricks, reports, events, states, saved, stopped, last };
}
/** An entry that nobody touches. */
const plain = async () => {
  const { practice, saved, states } = await open();
  await practice.save(ANA, ID);
  await saved();
  expect(states().filter((s) => s === 'typing')).toHaveLength(1);
  const files = practice.files();
  practice.close();
  return files;
};

describe('each attack is found, and the entry is typed again from the clean book', () => {
  it.each([
    ['byte', { by: 'field', key: 'name', asked: 'SAMPLE, ANA', found: 'TAMPLE, ANA' }],
    ['gone', { by: 'missing' }],
    ['old', { by: 'old', row: '1' }],
    ['power', { by: 'cut' }],
  ] as const)('%s', async (trick, finding) => {
    const { practice, tricks, reports, states, saved, stopped, last } = await open({ slow: trick === 'power' });
    tricks.face.arm(trick);
    tricks.sends(ID);
    await practice.save(ANA, ID);
    await stopped();
    expect(practice.stored().has(ID)).toBe(false);
    await saved();
    expect(reports.map((r) => r.state)).toEqual(['ready', 'done', 'stopped']);
    expect(last()).toMatchObject({ id: ID, trick, finding });
    // Typed twice, and called saved once, at the very end.
    expect(states().filter((s) => s === 'typing')).toHaveLength(2);
    expect(states().indexOf('saved')).toBe(states().length - 1);
    // What is kept is byte for byte what an entry without any attack gives.
    expect(await bookSha(practice.files())).toBe(await bookSha(await plain()));
    practice.close();
  });
});

it('the change that is shown is the change that was made', () => {
  const before = customers(book);
  const { start, size } = shape(before);
  for (const kind of ['byte', 'old'] as const) {
    const { files, change } = attack(kind, book);
    const after = customers(files);
    expect([...after.keys()].filter((i) => after[i] !== before[i])).toEqual([change.at]);
    expect([change.from, change.to]).toEqual([before[change.at], after[change.at]]);
    expect(change).toMatchObject({ file: map.file, count: 1 });
  }
  const { files, change } = attack('gone', book);
  expect(customers(files).length).toBe(before.length - size);
  expect(change).toEqual({ file: map.file, at: start + 21 * size, count: size });
  expect(checker.rows(files).map((r) => r.key)).toEqual(checker.rows(book).map((r) => r.key).slice(0, -1));
});

it('a checker that lets everything pass is seen at once: the page is told that it got through', async () => {
  const lenient = { ...checker, check: ({ draft }: Parameters<Checker['check']>[0]) => ({ sha: draft.sha, parentSha: '', unchanged: 0, receipt: draft }) } as unknown as Checker;
  const { practice, tricks, saved, last } = await open({ broken: lenient });
  tricks.face.arm('byte');
  tricks.sends(ID);
  await practice.save(ANA, ID);
  await saved();
  expect(last()).toMatchObject({ state: 'through' });
  practice.close();
});

it('the checker of the cloud says no to each attack by itself, without the second look of this page', async () => {
  for (const kind of ['byte', 'gone', 'old'] as const) {
    const check = vi.fn(checker.check);
    const { practice, saved } = await open({ broken: { ...checker, check } });
    practice.meddle(ID, { touch: (files) => attack(kind, files).files, stopped: () => undefined, kept: () => undefined });
    await practice.save(ANA, ID);
    await saved();
    expect(check.mock.results.map((r) => r.type), kind).toEqual(['throw', 'return']);
    practice.close();
  }
});

it('one trick is for one entry, and without one nobody touches the files', async () => {
  const { practice, tricks, reports, states, saved } = await open();
  tricks.face.arm('byte');
  tricks.face.arm(undefined);
  tricks.sends(ID);
  await practice.save(ANA, ID);
  await saved();
  expect(reports).toEqual([]);
  expect(states().filter((s) => s === 'typing')).toHaveLength(1);
  practice.close();
});

/** Changes the byte at each of these places, one after the other, and gives back the places where it was saved all the same. */
async function sweep(places: (files: Files) => number[], change = (byte: number) => byte ^ 1) {
  const { practice } = await open();
  let left: number[] | undefined;
  const through: number[] = [];
  let looked = 0;
  await new Promise<void>((done, fail) => {
    const hand = (): Hand => {
      let at: number | undefined;
      return {
        touch(files) {
          left ??= places(files);
          at = left.shift();
          if (at === undefined) return files;
          looked++;
          const bytes = customers(files).slice();
          bytes[at] = change(bytes[at]!);
          return files.map(([name, old]) => [name, name === map.file ? bytes : old]);
        },
        // The entry goes back to the line, and the next byte is for its next try.
        stopped() { practice.meddle(ID, hand()); },
        kept() { if (at === undefined) done(); else { through.push(at); fail(Error(`byte ${at} got through, after ${looked}`)); } },
      };
    };
    practice.meddle(ID, hand());
    void practice.save(ANA, ID);
  }).catch((error: unknown) => { if (!through.length) throw error; });
  practice.close();
  return { looked, through, left: left ?? [] };
}
it('the first and the last byte of every column, in the new record and in an old one, cannot be changed without a no', async () => {
  const { count, start, size } = shape(customers(book));
  const ends = [0, ...columns(customers(book)).flatMap(({ at, width }) => [at, at + width - 1])];
  const date = columns(customers(book)).find((c) => c.name === 'DATCLI')!;
  const own = ends.filter((i) => i < date.at || i >= date.at + date.width);
  const { looked, through } = await sweep(() => [...own.map((i) => start + count * size + i), ...ends.map((i) => start + 4 * size + i)]);
  expect(through).toEqual([]);
  expect(looked).toBe(own.length + ends.length);
}, 60000);

it('the program writes the day into the new record by itself, and another day there gets a no too', async () => {
  const { count, start, size } = shape(customers(book));
  const day = start + count * size + columns(customers(book)).find((c) => c.name === 'DATCLI')!.at + 7;
  expect((await sweep(() => [day])).through).toEqual([]);
});
