// Somebody else works at the old computer while the practice copy has entries to type. The book and the checker are the real ones, and
// the old program is a stand-in that writes real records into the real file. The real program does the same in bench/twin.
import type { JobInSnapshot, LiveEvent } from '@1994/contract';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Checker } from '../../src/local/checker';
import type { Computers } from '../../src/local/computer';
import { Stop } from '../../src/local/driver';
import { KeepError, openKeep, type Keep } from '../../src/local/keep';
import type { Files } from '../../src/local/pc.worker';
import { runPractice } from '../../src/local/practice';
import { map } from '../../src/local/sccv';
import { initial, receive } from '../../src/phone/store';
import { book, customers, edited, oldComputers, program, realChecker, shape, typed, type Person } from './book';

let checker: Checker;
beforeAll(async () => { checker = await realChecker(); });

const ONE = '11111111-1111-4111-8111-111111111111';
const TWO = '22222222-2222-4222-8222-222222222222';
const ANA = { name: 'Sample, Ana', postcode: '13010000', state: 'SP', group: 'N' };
const BEA = { ...ANA, name: 'Sample, Bea' };
const PHONE = '(0019)555-0199';
/** What the desk types. It gets the number that our entry had in mind. */
const byDesk = (files: Files) => typed(files, '23', { NOMCLI: 'SAMPLE, DESK', CEPCLI: '13010001', UFCLI: 'SP', CONSOR: 'N' });
const phone = (files: Files) => edited(files, '5', { TELCLI: PHONE });
const parts = (files: Files): Files => files.map(([name, bytes]) => [name, name === 'CVBPECAS.DBF' ? Uint8Array.from([...bytes, 7]) : bytes]);
const once = (work: (files: Files) => Files) => { let left = 1; return (files: Files) => (left-- > 0 ? work(files) : files); };

/** The old computer takes for ever to open a customer, or to type, for the nth time, until its plug is pulled. Then its files are out of reach too. */
function hangs(nth: number, what: 'open' | 'type' = 'open') {
  let end: (why: Error) => void = () => undefined;
  let here: () => void = () => undefined;
  const held = new Promise<void>((done) => { here = done; });
  let looked = 0;
  const pcs = (own: Computers): Computers => ({
    make(seen) {
      const pc = own.make(seen);
      let off = false;
      const held = () => new Promise<never>((_, fail) => { end = (why) => { off = true; fail(why); }; here(); });
      return {
        ...pc,
        open: (plan) => (what === 'open' && ++looked === nth ? held() : pc.open(plan)),
        type: async (plan) => { const nthTime = what === 'type' && ++looked === nth; await pc.type(plan); if (nthTime) await held(); },
        files: () => (off ? Promise.reject(new Error('off')) : pc.files()),
      };
    },
    end() { end(new Error('off')); own.end(); },
  });
  return { held, pcs };
}

let n = 0;
const database = () => `desk ${n++}`;
interface Given { person?: Person; typing?: () => Promise<void>; change?: (keep: Keep) => Keep; pcs?: (own: Computers) => Computers }
async function tab(name: string, { person, typing, change = (keep) => keep, pcs = (own) => own }: Given = {}) {
  const events: LiveEvent[] = [];
  let page = initial('');
  const practice = await runPractice({ keep: change(await openKeep(name)), checker, computers: pcs(oldComputers(checker, typing, person)), program, book }, {
    dark: 0, onEvent(event) { events.push(event); if (!page.shopId) page = initial(event.shopId); page = receive(page, event, 0); },
  });
  const job = (id: string): JobInSnapshot | undefined => page.jobs.get(id);
  return {
    practice, events, job, page: () => page,
    ends: (id: string, state: string) => vi.waitFor(() => expect(job(id)?.state).toBe(state), { timeout: 4000 }),
    typings: (id: string) => events.filter((e) => e.t === 'job' && e.id === id && e.state === 'typing').length,
    desks: () => [...page.jobs.values()].filter((j) => j.kind === 'desk'),
  };
}
/** The last customers of a book, as number and name. */
const last = (files: Files, count: number) => checker.rows(files).slice(-count).map((r) => [r.key, r.values.NOMCLI]);
const phoneOf = (files: Files, key: string) => checker.rows(files).find((r) => r.key === key)!.values.TELCLI;
/** What the browser itself holds, for somebody who comes back later. */
const kept = async (name: string) => {
  const keep = await openKeep(name);
  await keep.shop({ shopId: 'nobody', deviceId: 'nobody' });
  const all = await keep.load();
  keep.close();
  return all;
};

describe('the desk worked before the first letter, and both are kept', () => {
  it('a customer that took our number', async () => {
    const name = database();
    const { practice, ends, job, desks, typings, events } = await tab(name, { person: { before: once(byDesk) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'saved');
    expect(last(practice.files(), 2)).toEqual([['23', 'SAMPLE, DESK'], ['24', 'SAMPLE, ANA']]);
    expect(typings(ONE)).toBe(2);
    // The work of the desk has a revision and a receipt of its own, and ours counts from there.
    expect(desks()).toMatchObject([{ state: 'saved', receipt: { kind: 'desk', place: 'practice', rev: 1 } }]);
    expect(job(ONE)!.receipt).toMatchObject({ rev: 2, rowsBefore: 23, rowsAfter: 24 });
    expect(events.filter((e) => e.t === 'record')).toMatchObject([{ rev: 1, key: '23', values: { name: 'SAMPLE, DESK' } }, { rev: 2, key: '24' }]);
    practice.close();
    const all = await kept(name);
    expect(last(all.head!.files, 2)).toEqual([['23', 'SAMPLE, DESK'], ['24', 'SAMPLE, ANA']]);
    expect(all.line.map((e) => [e.view.kind, e.view.state]).sort()).toEqual([['add', 'saved'], ['desk', 'saved']]);
  });

  it('a new phone number for an old customer', async () => {
    const { practice, ends, job, desks } = await tab(database(), { person: { before: once(phone) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'saved');
    expect(phoneOf(practice.files(), '5')).toBe(PHONE);
    expect(last(practice.files(), 1)).toEqual([['23', 'SAMPLE, ANA']]);
    expect(desks()).toHaveLength(1);
    expect(job(ONE)!.receipt).toMatchObject({ rev: 2, rowsBefore: 22, rowsAfter: 23 });
    practice.close();
  });

  it('somebody is still in another part of the program, so it does not even come to its menu', async () => {
    let busy = true;
    const pcs = (own: Computers): Computers => ({ ...own, make: (seen) => {
      const pc = own.make(seen);
      let here = false;
      return { ...pc, type: async (plan) => { if (busy) { busy = false; here = true; throw new Stop('stopped', 'no menu'); } return pc.type(plan); }, files: async () => (here ? phone(await pc.files()) : pc.files()) };
    } });
    const { practice, ends } = await tab(database(), { pcs });
    await practice.save(ANA, ONE);
    await ends(ONE, 'saved');
    expect(phoneOf(practice.files(), '5')).toBe(PHONE);
    expect(last(practice.files(), 1)).toEqual([['23', 'SAMPLE, ANA']]);
    practice.close();
  });

  it('a customer that the desk deleted', async () => {
    const without = (files: Files) => files.map(([name, old]) => {
      if (name !== map.file) return [name, old] as [string, Uint8Array];
      const now = old.slice();
      now[shape(old).start + 4 * shape(old).size] = 0x2a;
      return [name, now] as [string, Uint8Array];
    });
    const { practice, ends, events } = await tab(database(), { person: { before: once(without) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'saved');
    expect(checker.rows(practice.files()).map((r) => r.key)).toEqual(['1', '2', '3', '4', ...Array.from({ length: 18 }, (_, i) => String(i + 6))]);
    expect(events.filter((e) => e.t === 'record')).toMatchObject([{ op: 'delete', rev: 1, key: '5' }, { op: 'upsert', rev: 2, key: '23' }]);
    practice.close();
  });

  it('two times in a row, so it takes no try away from the entry', async () => {
    let left = 2;
    const person: Person = { before: (files) => (left-- > 0 ? edited(files, String(left + 5), { TELCLI: PHONE }) : files) };
    const { practice, ends, desks } = await tab(database(), { person });
    await practice.save(ANA, ONE);
    await ends(ONE, 'saved');
    expect([phoneOf(practice.files(), '5'), phoneOf(practice.files(), '6')]).toEqual([PHONE, PHONE]);
    expect(desks()).toHaveLength(2);
    practice.close();
  });

  it('the plug is pulled while the work of the desk is being looked at', async () => {
    const { held, pcs } = hangs(1);
    const { practice, ends } = await tab(database(), { person: { before: once(phone) }, pcs });
    await practice.save(ANA, ONE);
    await held;
    await practice.cut();
    await ends(ONE, 'saved');
    expect(phoneOf(practice.files(), '5')).toBe(PHONE);
    expect(last(practice.files(), 1)).toEqual([['23', 'SAMPLE, ANA']]);
    practice.close();
  });

  it('the plug is pulled while we type after the desk', async () => {
    const { held, pcs } = hangs(1, 'type');
    const { practice, ends } = await tab(database(), { person: { before: once(phone) }, pcs });
    await practice.save(ANA, ONE);
    await held;
    await practice.cut();
    await ends(ONE, 'saved');
    expect(phoneOf(practice.files(), '5')).toBe(PHONE);
    expect(last(practice.files(), 1)).toEqual([['23', 'SAMPLE, ANA']]);
    practice.close();
  });
});

describe('when it cannot be told apart, nothing is called saved, and the work of the desk stays', () => {
  it('an old customer changed while we typed', async () => {
    const name = database();
    const { practice, ends, typings } = await tab(name, { person: { after: once(phone) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'unsure');
    expect(practice.stored().has(ONE)).toBe(false);
    expect(typings(ONE)).toBe(1);
    expect(phoneOf(practice.files(), '5')).toBe(PHONE);
    expect(phoneOf((await kept(name)).head!.files, '5')).toBe(PHONE);
    // The next entry goes on from that book.
    await practice.save(BEA, TWO);
    await ends(TWO, 'saved');
    expect(phoneOf(practice.files(), '5')).toBe(PHONE);
    expect(last(practice.files(), 1)[0]![1]).toBe('SAMPLE, BEA');
    practice.close();
  });

  it('the plug is pulled at that moment: our entry can be in the book, so it is not typed a second time', async () => {
    const { held, pcs } = hangs(2); // the first time is the computer where we typed
    const { practice, ends, typings } = await tab(database(), { person: { after: once(phone) }, pcs });
    await practice.save(ANA, ONE);
    await held;
    await practice.cut();
    await ends(ONE, 'unsure');
    expect(phoneOf(practice.files(), '5')).toBe(PHONE);
    expect(checker.rows(practice.files()).filter((r) => r.values.NOMCLI === 'SAMPLE, ANA')).toHaveLength(1);
    expect(typings(ONE)).toBe(2); // the second time it came to its turn, and no key was pressed
    practice.close();
  });

  it('one customer more than we typed', async () => {
    const { practice, ends } = await tab(database(), { person: { after: once((files) => typed(files, '77', { NOMCLI: 'SAMPLE, DESK', CEPCLI: '13010001', UFCLI: 'SP', CONSOR: 'N' })) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'unsure');
    expect(last(practice.files(), 1)).toEqual([['77', 'SAMPLE, DESK']]);
    practice.close();
  });

  it('something in another file of the shop: no screen of ours can show it, so a person taps before anything is typed', async () => {
    const { practice, ends } = await tab(database(), { person: { before: once(parts) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'conflict');
    const had = parts(book).find(([name]) => name === 'CVBPECAS.DBF')![1];
    const has = () => practice.files().find(([name]) => name === 'CVBPECAS.DBF')![1];
    expect(has()).toEqual(had);
    expect(last(practice.files(), 1)[0]![0]).toBe('22');
    expect(practice.stored().has(ONE)).toBe(false);
    // "Keep mine" sends the same entry again. It is typed into the book with the work of the desk.
    expect(await practice.save(ANA, ONE)).toEqual({ id: ONE });
    await ends(ONE, 'saved');
    expect(has()).toEqual(had);
    expect(last(practice.files(), 1)).toEqual([['23', 'SAMPLE, ANA']]);
    practice.close();
  });

  it('the second computer does not show it as the file has it: nothing is typed into the older book, not even after a tap', async () => {
    let bad = true;
    const pcs = (own: Computers): Computers => ({ ...own, make: (seen) => { const pc = own.make(seen); return { ...pc, open: async (plan) => (bad && checker.decode(plan.code) === '5' ? undefined : pc.open(plan)) }; } });
    const { practice, ends, job } = await tab(database(), { person: { before: once(phone) }, pcs });
    await practice.save(ANA, ONE);
    await ends(ONE, 'conflict');
    const first = job(ONE)!.stateVersion;
    await practice.save(ANA, ONE);
    await vi.waitFor(() => expect(job(ONE)).toMatchObject({ state: 'conflict', stateVersion: expect.toSatisfy((v: number) => v > first) as number }));
    expect(practice.files().map(([, b]) => b.length)).toEqual(book.map(([, b]) => b.length));
    bad = false;
    await practice.save(ANA, ONE);
    await ends(ONE, 'saved');
    expect(phoneOf(practice.files(), '5')).toBe(PHONE);
    practice.close();
  });

  it('a browser without room', async () => {
    let room = false;
    const change = (keep: Keep): Keep => ({ ...keep, save: async (...all) => { if (!room) throw new KeepError('full'); return keep.save(...all); } });
    const { practice, ends, job } = await tab(database(), { person: { before: once(phone) }, change });
    await practice.save(ANA, ONE);
    await ends(ONE, 'set_aside');
    expect(job(ONE)!.reason).toBe('storage_full');
    room = true;
    await practice.save(ANA, ONE);
    await ends(ONE, 'saved');
    expect(phoneOf(practice.files(), '5')).toBe(PHONE);
    practice.close();
  });

  it('another tab went on from the same book, so the two cannot both be kept', async () => {
    const name = database();
    let work = (files: Files) => files;
    const here = await tab(name, { person: { before: (files) => work(files) } });
    const other = await tab(name);
    await other.practice.save(BEA, TWO);
    await other.ends(TWO, 'saved');
    work = phone;
    await here.practice.save(ANA, ONE);
    await here.ends(ONE, 'conflict');
    work = (files) => files;
    await here.practice.save(ANA, ONE);
    await vi.waitFor(() => expect(here.typings(ONE)).toBeGreaterThan(1));
    await here.ends(ONE, 'conflict');
    expect(here.practice.stored().has(ONE)).toBe(false);
    other.practice.close();
    here.practice.close();
  });

  it('another tab went on, and somebody worked at the computer that still stood here', async () => {
    const name = database();
    let worked = false;
    const pcs = (own: Computers): Computers => ({ ...own, make: (seen) => { const pc = own.make(seen); return { ...pc, files: async () => (worked ? phone(await pc.files()) : pc.files()) }; } });
    const here = await tab(name, { pcs });
    const other = await tab(name);
    await other.practice.save(ANA, ONE);
    await other.ends(ONE, 'saved');
    await here.practice.save(ANA, ONE); // the same entry, so this tab takes over the book of the other one and types nothing
    await here.ends(ONE, 'saved');
    worked = true;
    await here.practice.save(BEA, TWO);
    await here.ends(TWO, 'conflict');
    expect(here.practice.stored().has(TWO)).toBe(false);
    other.practice.close();
    here.practice.close();
  });
});

describe('a fault of our own typing, or of a file, is nobody else\'s work', () => {
  const wrongWord = (files: Files) => edited(files, '23', { NOMCLI: 'SAMPLE, ENA' });
  it('a wrong word in our own customer is typed again from the clean book', async () => {
    const { practice, ends, desks, typings } = await tab(database(), { person: { after: once(wrongWord) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'saved');
    expect(typings(ONE)).toBe(2);
    expect(desks()).toEqual([]);
    expect(last(practice.files(), 2)).toEqual([[...last(book, 1)[0]!], ['23', 'SAMPLE, ANA']]);
    practice.close();
  });

  it('the same wrong word two times sets the entry aside, and the book stays as it was', async () => {
    const { practice, ends, desks } = await tab(database(), { person: { after: wrongWord } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'set_aside');
    expect(desks()).toEqual([]);
    expect(customers(practice.files())).toEqual(customers(book));
    practice.close();
  });

  it.each([1, 9])('an old record that is wrong only in the file that came out %i times: the old screen shows the right one', async (times) => {
    let left = times;
    const pcs = (own: Computers): Computers => ({ ...own, make: (seen) => {
      const pc = own.make(seen);
      return { ...pc, async files() {
        const files = await pc.files();
        // Only after typing. The second computer of the same entry then reads what the first one gave.
        if (shape(customers(files)).count !== 23 || left-- <= 0) return files;
        return edited(files, '1', { NOMCLI: 'ZAMPLE' });
      } };
    } });
    const { practice, ends, desks, typings } = await tab(database(), { pcs });
    await practice.save(ANA, ONE);
    await ends(ONE, times === 1 ? 'saved' : 'set_aside');
    expect(typings(ONE)).toBe(2);
    expect(desks()).toEqual([]);
    expect(checker.rows(practice.files())[0]!.values.NOMCLI).toBe(checker.rows(book)[0]!.values.NOMCLI);
    practice.close();
  });

  it('nobody was there: one typing, one revision, and no work of a desk', async () => {
    const { practice, ends, desks, typings, job } = await tab(database());
    await practice.save(ANA, ONE);
    await ends(ONE, 'saved');
    expect([typings(ONE), desks().length, job(ONE)!.receipt!.rev]).toEqual([1, 0, 1]);
    practice.close();
  });
});
