// Two tabs, and a browser without room. The old program is a stand-in that writes one row; the book and the entries are in a real database.
import type { JobInSnapshot, LiveEvent } from '@1994/contract';
import { expect, it, vi } from 'vitest';
import { bookSha, type BookRow, type Checker } from '../../src/local/checker';
import type { Computer, Computers } from '../../src/local/computer';
import type { Plan } from '../../src/local/driver';
import { KeepError, openKeep, type Keep } from '../../src/local/keep';
import type { Files } from '../../src/local/pc.worker';
import { runPractice } from '../../src/local/practice';
import { BOXES, map } from '../../src/local/sccv';
import { initial, receive } from '../../src/phone/store';

const ONE = '11111111-1111-4111-8111-111111111111';
const TWO = '22222222-2222-4222-8222-222222222222';
const values = (name: string) => ({ name, postcode: '13010000', state: 'SP', group: 'N' });
const code = new TextEncoder();
const text = new TextDecoder();
const program: Files = [['PROG.EXE', new Uint8Array([1])]];
const book: Files = [[map.file, code.encode('[]')]];
const rowsOf = (files: Files) => JSON.parse(text.decode(files.find(([name]) => name === map.file)![1])) as BookRow[];

const checker = {
  encode: (t: string) => code.encode(t), decode: (b: Uint8Array) => text.decode(b), rows: rowsOf,
  check: ({ draft, parentSha }: Parameters<Checker['check']>[0]) => ({ sha: draft.sha, parentSha, unchanged: 0, receipt: draft }),
} as unknown as Checker;

/** `typing` lets a test hold the old program in the middle of an entry. */
function computers(typing: () => Promise<void> = async () => undefined): Computers {
  return {
    make: () => {
      let files: Files = [];
      return {
        start: async (all) => { files = all; },
        type: async (plan: Plan) => {
          await typing();
          const rows = rowsOf(files);
          const row = Object.fromEntries(BOXES.map((b, i) => [b.column, text.decode(plan.boxes[i]!.want).replace(/^ {2}\/ {2}\/$/, '')]));
          rows.push({ number: rows.length + 1, key: text.decode(plan.code), deleted: false, values: row, bytes: {} as never });
          rows.at(-1)!.bytes = Object.fromEntries(Object.keys(row).map((k) => [k, '']));
          files = files.map(([name, bytes]) => [name, name === map.file ? code.encode(JSON.stringify(rows)) : bytes]);
        },
        open: async (plan: Plan) => ({ code: plan.code, boxes: plan.boxes.map((b) => b.want) }),
        files: async () => files, days: async () => ({ start: '20261231', end: '20261231' }), rest: async () => undefined, end: () => undefined,
      } satisfies Computer;
    },
    end: () => undefined,
  };
}

let n = 0;
const database = () => `practice ${n++}`;
/** One tab. Its page hears the messages through the real store. */
async function tab(name: string, { typing, change = (keep) => keep }: { typing?: () => Promise<void>; change?: (keep: Keep) => Keep } = {}) {
  const keep = change(await openKeep(name));
  let page = initial('');
  const gone = vi.fn();
  const practice = await runPractice({ keep, checker, computers: computers(typing), program, book }, {
    onGone: gone,
    onEvent(event: LiveEvent) { if (!page.shopId) page = initial(event.shopId); page = receive(page, event, 0); },
  });
  const job = (id: string): JobInSnapshot | undefined => page.jobs.get(id);
  return { practice, keep, job, state: (id: string) => job(id)?.state, page: () => page, gone };
}
const kept = async (name: string) => {
  const keep = await openKeep(name);
  await keep.shop({ shopId: 'nobody', deviceId: 'nobody' }); // gives the number of the book that is there
  const all = await keep.load();
  keep.close();
  return all;
};
const gate = () => { let open!: () => void; const shut = new Promise<void>((done) => { open = done; }); return { shut, open }; };
const full = async () => { throw new KeepError('full'); };

it('the stand-in types one entry, and it is kept with its receipt', async () => {
  const name = database();
  const { practice, state } = await tab(name);
  await practice.save(values('ANA'), ONE);
  await vi.waitFor(() => expect(state(ONE)).toBe('saved'));
  const { head, line } = await kept(name);
  expect(head!.sha).toBe(await bookSha(head!.files));
  expect(line).toMatchObject([{ view: { id: ONE, state: 'saved' } }]);
  expect(practice.stored().has(ONE)).toBe(true);
  practice.close();
});

it('two tabs that recover the same entry keep one record and one receipt, and both say Saved', async () => {
  const name = database();
  // The page was closed while this one was being typed.
  const closed = gate();
  const before = await tab(name, { typing: () => closed.shut });
  await before.practice.save(values('ANA'), ONE);
  await vi.waitFor(() => expect(before.state(ONE)).toBe('typing'));
  before.practice.close();
  closed.open();
  const slow = gate();
  // Both read the book before either of them types.
  const [both, reads] = [gate(), vi.fn()];
  const change = (keep: Keep): Keep => ({ ...keep, load: async () => { const all = await keep.load(); reads(); if (reads.mock.calls.length === 2) both.open(); await both.shut; return all; } });
  const [second, first] = await Promise.all([tab(name, { typing: () => slow.shut, change }), tab(name, { change })]);
  await vi.waitFor(() => expect(first.state(ONE)).toBe('saved'));
  slow.open();
  await vi.waitFor(() => expect(second.state(ONE)).toBe('saved'));
  expect(second.practice.stored().has(ONE)).toBe(true);
  expect(second.page().needSnapshot).toBe(false);
  // The tab that lost goes on from the book of the other one.
  await second.practice.save(values('BEA'), TWO);
  await vi.waitFor(() => expect(second.state(TWO)).toBe('saved'));
  const { head, line } = await kept(name);
  expect(rowsOf(head!.files).map((r) => r.values.NOMCLI)).toEqual(['ANA', 'BEA']);
  expect(line.map((e) => [e.view.id, e.view.state])).toEqual([[ONE, 'saved'], [TWO, 'saved']]);
  first.practice.close();
  second.practice.close();
});

it('a tab that stopped trying does not make a second record when another tab was still typing', async () => {
  const name = database();
  const closed = gate();
  const before = await tab(name, { typing: () => closed.shut });
  await before.practice.save(values('ANA'), ONE);
  await vi.waitFor(() => expect(before.state(ONE)).toBe('typing'));
  before.practice.close();
  closed.open();
  const slow = gate();
  const typing = await tab(name, { typing: () => slow.shut });
  await vi.waitFor(() => expect(typing.state(ONE)).toBe('typing'));
  const other = await tab(name);
  expect(other.job(ONE)).toMatchObject({ state: 'set_aside', reason: 'cut twice' });
  slow.open();
  await vi.waitFor(() => expect(typing.state(ONE)).toBe('saved'));
  // "Try again" keeps the number.
  expect(await other.practice.save(values('ANA'), ONE)).toEqual({ id: ONE });
  await vi.waitFor(() => expect(other.state(ONE)).toBe('saved'));
  expect(rowsOf((await kept(name)).head!.files)).toHaveLength(1);
  typing.practice.close();
  other.practice.close();
});

it('a number that another tab has saved is answered with that entry, and not typed again', async () => {
  const name = database();
  const second = await tab(name);
  const first = await tab(name);
  await first.practice.save(values('ANA'), ONE);
  await vi.waitFor(() => expect(first.state(ONE)).toBe('saved'));
  expect(await second.practice.save(values('ANA'), ONE)).toEqual({ id: ONE });
  await vi.waitFor(() => expect(second.state(ONE)).toBe('saved'));
  await expect(second.practice.save(values('BEA'), ONE)).rejects.toThrow(/different body/);
  expect(rowsOf((await kept(name)).head!.files)).toHaveLength(1);
  first.practice.close();
  second.practice.close();
});

it('a browser that fills up before the first letter says so, and the next entry goes on', async () => {
  const name = database();
  let room = false;
  const change = (keep: Keep): Keep => ({ ...keep, put: (e) => (!room && e.view.id === ONE && e.view.state !== 'waiting' ? full() : keep.put(e)) });
  const { practice, state, job } = await tab(name, { change });
  await practice.save(values('ANA'), ONE);
  await practice.save(values('BEA'), TWO);
  await vi.waitFor(() => expect(job(ONE)).toMatchObject({ state: 'set_aside', reason: 'storage_full' }));
  await vi.waitFor(() => expect(state(TWO)).toBe('saved'));
  expect(state(ONE)).toBe('set_aside');
  // The same number goes on when there is room, so a reload in between cannot make two of it.
  room = true;
  expect(await practice.save(values('ANA'), ONE)).toEqual({ id: ONE });
  await vi.waitFor(() => expect(state(ONE)).toBe('saved'));
  practice.close();
  const later = await tab(name);
  await new Promise((done) => setTimeout(done, 30));
  expect(rowsOf(later.practice.files()).map((r) => r.values.NOMCLI)).toEqual(['BEA', 'ANA']);
  later.practice.close();
});

/** Another tab throws the book away and begins a new one. */
const newBook = async (name: string) => { const keep = await openKeep(name); await keep.clear(); keep.close(); return tab(name); };
it.each(['look', 'save', 'typing'] as const)('a tab whose book was thrown away finds that out, and writes nothing into the next book: %s', async (how) => {
  const name = database();
  const slow = gate();
  const old = await tab(name, { typing: () => (how === 'typing' ? slow.shut : Promise.resolve()) });
  if (how !== 'look') await old.practice.save(values('ANA'), ONE);
  if (how === 'save') await vi.waitFor(() => expect(old.state(ONE)).toBe('saved'));
  if (how === 'typing') await vi.waitFor(() => expect(old.state(ONE)).toBe('typing'));
  const next = await newBook(name);
  expect(next.practice.shopId).not.toBe(old.practice.shopId);
  expect(old.gone).not.toHaveBeenCalled();
  if (how === 'look') await old.practice.check();
  if (how === 'save') await expect(old.practice.save(values('BEA'), TWO)).rejects.toMatchObject({ why: 'open_elsewhere' });
  slow.open();
  await vi.waitFor(() => expect(old.gone).toHaveBeenCalledOnce());
  expect(await kept(name)).toEqual({ head: undefined, line: [] });
  await next.practice.check();
  expect(next.gone).not.toHaveBeenCalled();
  next.practice.close();
});
