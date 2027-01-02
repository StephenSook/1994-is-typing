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
import { book, edited, parts, oldComputers, program, realChecker, shape, typed, type Person } from './book';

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
const once = (work: (files: Files) => Files) => { let left = 1; return (files: Files) => (left-- > 0 ? work(files) : files); };

let n = 0;
const database = () => `desk ${n++}`;
interface Given { person?: Person; typing?: () => Promise<void>; change?: (keep: Keep) => Keep; pcs?: (own: Computers) => Computers }
async function tab(name: string, { person, typing, change = (keep) => keep, pcs = (own) => own }: Given = {}) {
  const events: LiveEvent[] = [];
  let page = initial('');
  const practice = await runPractice({ keep: change(await openKeep(name)), checker, computers: pcs(oldComputers(checker, typing, person)), program, book }, {
    dark: 0, onEvent(event) { events.push(event); if (!page.shopId) page = { ...initial(event.shopId), local: () => true }; page = receive(page, event, 0); },
  });
  const job = (id: string): JobInSnapshot | undefined => page.jobs.get(id);
  return {
    practice, events, job, page: () => page,
    ends: (id: string, state: string) => vi.waitFor(() => expect(job(id)?.state).toBe(state), { timeout: 4000 }),
    typings: (id: string) => events.filter((e) => e.t === 'job' && e.id === id && e.state === 'typing').length,
  };
}
const phoneOf = (files: Files, key: string) => checker.rows(files).find((r) => r.key === key)!.values.TELCLI;
/** What the browser itself holds, for somebody who comes back later. */
const kept = async (name: string) => {
  const keep = await openKeep(name);
  await keep.shop({ shopId: 'nobody', deviceId: 'nobody' });
  const all = await keep.load();
  keep.close();
  return all;
};

/** The disk of a book, as an old computer holds it. */
const diskOf = (files: Files): Files => [...program, ...files];
const without = (files: Files): Files => files.map(([name, old]) => {
  if (name !== map.file) return [name, old];
  const now = old.slice();
  now[shape(old).start + 4 * shape(old).size] = 0x2a; // the mark of a deleted row, on customer 5
  return [name, now];
});
const few = () => new Promise((done) => { setTimeout(done, 40); });
const names = (files: Files) => checker.rows(files).map((r) => r.values.NOMCLI).filter((who) => !checker.rows(book).some((old) => old.values.NOMCLI === who));
/** The browser's database gives back arrays of its own kind, so books are compared as text. */
const text = (files?: Files) => files?.map(([name, bytes]) => `${name} ${Buffer.from(bytes).toString('hex')}`);

const WORKS: [string, (files: Files) => Files][] = [
  ['a customer that took our number', byDesk],
  ['a new phone number for an old customer', phone],
  ['a customer that the desk deleted', without],
  ['something in another file of the shop', parts],
];
describe('the desk worked before our first letter: nothing is typed, and a person decides', () => {
  it.each(WORKS)('%s, and the person goes on with the book as it was found', async (_, work) => {
    const name = database();
    const { practice, ends, typings, job, events } = await tab(name, { person: { before: once(work) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'unsure');
    await practice.save(BEA, TWO);
    await few();
    expect([typings(ONE), job(TWO)!.state, practice.stored().size]).toEqual([1, 'waiting', 0]);
    expect(text(practice.files()), 'the book of the shop is the last good one').toEqual(text(book));
    expect(practice.question()).toMatchObject({ id: ONE, files: work(diskOf(book)), usable: true });
    const all = await kept(name);
    expect(text(all.head!.files)).toEqual(text(book));
    expect(all.questions.map((q) => [q.entry, text(q.files)])).toEqual([[ONE, text(work(diskOf(book)))]]);
    // The same tap once more is no answer.
    await practice.save(ANA, ONE);
    await few();
    expect([job(ONE)!.state, typings(ONE)]).toEqual(['unsure', 1]);
    await practice.choose('found', practice.question()?.number ?? '');
    await ends(TWO, 'saved');
    expect(job(ONE)!.state).toBe('saved');
    const other = (files: Files) => text(files.filter(([file]) => file === 'CVBPECAS.DBF'));
    expect(other(practice.files())).toEqual(other(work(diskOf(book))));
    expect(checker.rows(practice.files()).filter((r) => r.values.NOMCLI !== 'SAMPLE, ANA' && r.values.NOMCLI !== 'SAMPLE, BEA')).toEqual(checker.rows(work(book)));
    expect(names(practice.files()).filter((who) => /ANA|BEA/.test(who!))).toEqual(['SAMPLE, ANA', 'SAMPLE, BEA']);
    expect(job(ONE)!.receipt!.rev).toBe(2);
    expect(events.filter((e) => e.t === 'record' && e.rev === 1)).toHaveLength(work === parts ? 0 : 1);
    practice.close();
  });

  it('the person goes back to the last good book', async () => {
    const name = database();
    const { practice, ends } = await tab(name, { person: { before: once(phone) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'unsure');
    await practice.choose('last', practice.question()?.number ?? '');
    await ends(ONE, 'saved');
    expect([phoneOf(practice.files(), '5'), names(practice.files())]).toEqual([phoneOf(book, '5'), ['SAMPLE, ANA']]);
    practice.close();
    expect((await kept(name)).questions).toEqual([]);
  });

  it('the desk goes on and on: each time a person is asked, and nothing is typed by itself', async () => {
    let left = 3;
    let wrote: () => void = () => undefined;
    const asks = () => new Promise<void>((done) => { wrote = done; });
    const change = (keep: Keep): Keep => ({ ...keep, ask: async (...all) => { await keep.ask(...all); wrote(); } });
    const { practice, ends, typings } = await tab(database(), { change, person: { before: (files) => (left > 0 ? edited(files, String(4 + left--), { TELCLI: PHONE }) : files) } });
    let question = asks();
    await practice.save(ANA, ONE);
    for (let asked = 1; asked <= 3; asked++) {
      await question;
      question = asks();
      await few();
      expect([typings(ONE), practice.question()?.usable]).toEqual([asked, true]);
      await practice.choose('found', practice.question()?.number ?? '');
    }
    await ends(ONE, 'saved');
    expect(['5', '6', '7'].map((key) => phoneOf(practice.files(), key))).toEqual([PHONE, PHONE, PHONE]);
    practice.close();
  });
});

describe('the desk worked while we typed', () => {
  it.each([...WORKS.slice(1), ['one customer more than we typed', (files: Files) => typed(files, '77', { NOMCLI: 'SAMPLE, DESK', CEPCLI: '13010001', UFCLI: 'SP', CONSOR: 'N' })] as (typeof WORKS)[number]])('%s: our entry can be in that book, so it is not typed again', async (_, work) => {
    const name = database();
    const first = await tab(name, { person: { after: once(work) } });
    await first.practice.save(ANA, ONE);
    await first.ends(ONE, 'unsure');
    expect([first.practice.stored().size, first.typings(ONE)]).toEqual([0, 1]);
    const found = first.practice.question()!.files!;
    expect(names(found)).toContain('SAMPLE, ANA');
    // It all stays after a cut and in the next page.
    await first.practice.cut();
    expect(text(first.practice.question()!.files)).toEqual(text(found));
    first.practice.close();
    const { practice, ends, job, typings } = await tab(name);
    await few();
    expect(practice.question()).toMatchObject({ id: ONE, usable: true });
    expect(text(practice.question()!.files)).toEqual(text(found));
    await practice.choose('found', practice.question()?.number ?? '');
    expect(job(ONE)).toMatchObject({ state: 'unsure', reason: 'may_be_there' });
    // "It is not there" and "Try again": the copy looks, and it can be there.
    await practice.save(ANA, ONE);
    await few();
    expect([job(ONE)!.state, typings(ONE), practice.question()]).toEqual(['unsure', 0, undefined]);
    await practice.save(BEA, TWO);
    await ends(TWO, 'saved');
    expect(names(practice.files()).filter((who) => who === 'SAMPLE, ANA')).toHaveLength(1);
    expect(practice.stored().has(ONE)).toBe(false);
    practice.close();
  });

  it('with the last good book our entry is typed again, because that book never had it', async () => {
    const { practice, ends } = await tab(database(), { person: { after: once(phone) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'unsure');
    await practice.choose('last', practice.question()?.number ?? '');
    await ends(ONE, 'saved');
    expect([phoneOf(practice.files(), '5'), names(practice.files())]).toEqual([phoneOf(book, '5'), ['SAMPLE, ANA']]);
    practice.close();
  });

  it('a wrong word in our own customer: nobody can say whose word that is', async () => {
    const { practice, ends } = await tab(database(), { person: { after: once((files) => edited(files, '23', { NOMCLI: 'SAMPLE, ENA' })) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'unsure');
    await practice.choose('found', practice.question()?.number ?? '');
    await few();
    expect([names(practice.files()), practice.stored().size]).toEqual([['SAMPLE, ENA'], 0]);
    practice.close();
  });

  it('a file is gone: the shop cannot go on with that disk, but it is kept until the person takes the last good book', async () => {
    const { practice, ends } = await tab(database(), { person: { after: once((files) => files.filter(([name]) => name !== 'CVBPECAS.DBF')) } });
    await practice.save(ANA, ONE);
    await ends(ONE, 'unsure');
    expect(practice.question()).toMatchObject({ usable: false, files: expect.any(Array) as unknown });
    await expect(practice.choose('found', practice.question()?.number ?? '')).rejects.toThrow('cannot go on');
    expect(practice.question()!.files).toHaveLength(book.length + program.length - 1);
    await practice.choose('last', practice.question()?.number ?? '');
    await ends(ONE, 'saved');
    practice.close();
  });
});

describe('the plug is pulled', () => {
  /** The first typing never ends by itself. `begun` is the moment when the old program is in the middle of it. */
  const held = () => {
    let here!: () => void;
    const begun = new Promise<void>((done) => { here = done; });
    let times = 0;
    return { begun, typing: () => { here(); return times++ ? Promise.resolve() : new Promise<void>(() => undefined); } };
  };
  it('while we typed, and the disk can be read and holds nothing else: it is typed again by itself', async () => {
    const { begun, typing } = held();
    const { practice, ends, typings } = await tab(database(), { typing });
    await practice.save(ANA, ONE);
    await begun;
    expect(typings(ONE)).toBe(1);
    await practice.cut();
    await ends(ONE, 'saved');
    expect([typings(ONE), names(practice.files())]).toEqual([2, ['SAMPLE, ANA']]);
    practice.close();
  });

  it('while we typed, and the disk cannot be read: a person taps first', async () => {
    const pcs = (own: Computers): Computers => ({ ...own, cut: async () => { await own.cut(); return undefined; } });
    const { begun, typing } = held();
    const { practice, ends, job, typings } = await tab(database(), { typing, pcs });
    await practice.save(ANA, ONE);
    await begun;
    expect(typings(ONE)).toBe(1);
    await practice.cut();
    await few();
    expect([job(ONE), typings(ONE)]).toMatchObject([{ state: 'unsure', reason: 'computer_lost' }, 1]);
    await practice.choose('last', practice.question()?.number ?? '');
    await ends(ONE, 'saved');
    expect(names(practice.files())).toEqual(['SAMPLE, ANA']);
    practice.close();
  });

  it('while nobody typed here, but somebody worked at the desk: the next entry waits for the answer', async () => {
    const pcs = (own: Computers): Computers => ({ ...own, cut: async () => { const disk = await own.cut(); return disk && phone(disk); } });
    const { practice, ends, typings, job } = await tab(database(), { pcs });
    await practice.cut();
    expect(practice.question()).toMatchObject({ id: undefined, usable: true }); // it is about the book, and no entry was there yet
    await practice.save(ANA, ONE);
    await few();
    expect([job(ONE)!.state, typings(ONE)]).toEqual(['waiting', 0]);
    await practice.choose('found', practice.question()?.number ?? '');
    await ends(ONE, 'saved');
    expect([phoneOf(practice.files(), '5'), names(practice.files())]).toEqual([PHONE, ['SAMPLE, ANA']]);
    practice.close();
  });
});

describe('a fault of our own, and nobody was at the desk', () => {
  const stops = (times: number) => { let left = times; return async () => { if (left-- > 0) throw new Stop('stopped', 'the screen was not what it must be'); }; };
  it.each([[1, 'saved', 2], [9, 'set_aside', 2]])('the typing stops %i times: %s', async (times, end, tries) => {
    const { practice, ends, typings } = await tab(database(), { typing: stops(times) });
    await practice.save(ANA, ONE);
    await ends(ONE, end);
    expect([typings(ONE), practice.question()]).toEqual([tries, undefined]);
    expect(names(practice.files())).toEqual(end === 'saved' ? ['SAMPLE, ANA'] : []);
    practice.close();
  });

  it('a browser without room for the question still types nothing', async () => {
    let room = false;
    const change = (keep: Keep): Keep => ({ ...keep, ask: async () => { throw new KeepError('full'); }, choose: async (...all) => { if (!room && all[2]) throw new KeepError('full'); return keep.choose(...all); } });
    const { practice, ends, typings } = await tab(database(), { person: { before: once(phone) }, change });
    await practice.save(ANA, ONE);
    await ends(ONE, 'unsure');
    await practice.save(ANA, ONE);
    await few();
    expect([typings(ONE), practice.question()!.usable, text(practice.files())]).toEqual([1, true, text(book)]);
    await expect(practice.choose('found', practice.question()?.number ?? '')).rejects.toMatchObject({ why: 'full' });
    expect(practice.question()!.usable).toBe(true);
    room = true;
    await practice.choose('found', practice.question()?.number ?? '');
    await ends(ONE, 'saved');
    expect(phoneOf(practice.files(), '5')).toBe(PHONE);
    practice.close();
  });

  it('nobody was there: one typing and one revision', async () => {
    const { practice, ends, typings, job } = await tab(database());
    await practice.save(ANA, ONE);
    await ends(ONE, 'saved');
    expect([typings(ONE), job(ONE)!.receipt!.rev, practice.question()]).toEqual([1, 1, undefined]);
    practice.close();
  });
});

describe('two tabs, in a browser that cannot hold one back', () => {
  it('what was found is older than the book that the other tab saved: it cannot take its place', async () => {
    const name = database();
    let met = false;
    const meets = async () => {
      if (met) return;
      met = true;
      const second = await tab(name);
      await second.practice.choose('last', second.practice.question()?.number ?? '');
      await second.ends(ONE, 'saved');
      second.practice.close();
    };
    const { practice, ends } = await tab(name, { typing: meets, person: { after: once(phone) } });
    await practice.save(ANA, ONE);
    await vi.waitFor(() => expect(practice.question()?.files).toBeDefined(), { timeout: 4000 });
    expect(practice.question()).toMatchObject({ id: undefined, usable: false }); // the other tab saved the entry, so only the files are left to ask about
    await expect(practice.choose('found', practice.question()?.number ?? '')).rejects.toThrow('cannot go on');
    expect(names(practice.files())).toEqual(['SAMPLE, ANA']);
    await practice.choose('last', practice.question()?.number ?? '');
    await ends(ONE, 'saved');
    expect([names(practice.files()), phoneOf(practice.files(), '5') === PHONE]).toEqual([['SAMPLE, ANA'], false]);
    practice.close();
  });

  it('somebody works at a computer that stands idle while the other tab goes on: that work is kept too', async () => {
    const name = database();
    let desk = false;
    const pcs = (own: Computers): Computers => ({ ...own, make: (seen) => { const pc = own.make(seen); return { ...pc, last: async () => { const disk = await pc.last(); return desk ? parts(disk) : disk; } }; } });
    const { practice } = await tab(name, { person: { before: once(phone) }, pcs });
    await practice.save(ANA, ONE);
    await vi.waitFor(() => expect(practice.question()?.usable).toBe(true), { timeout: 4000 });
    await practice.cut(); // a new computer stands there now, and the question is still open
    const second = await tab(name);
    await second.practice.choose('last', second.practice.question()?.number ?? '');
    await second.ends(ONE, 'saved');
    second.practice.close();
    desk = true;
    await practice.choose('last', practice.question()?.number ?? '');
    await vi.waitFor(() => expect(practice.question()?.files).toBeDefined(), { timeout: 4000 });
    expect(practice.question()).toMatchObject({ usable: false });
    expect(text(practice.question()!.files)).toEqual(text(parts(diskOf(book))));
    expect(names(practice.files())).toEqual(['SAMPLE, ANA']);
    practice.close();
  });

  it('two questions about one entry: after the first answer it still asks', async () => {
    const name = database();
    const first = await tab(name, { person: { before: once(phone) } });
    await first.practice.save(ANA, ONE);
    await vi.waitFor(() => expect(first.practice.question()?.usable).toBe(true), { timeout: 4000 });
    first.practice.close();
    const { head, questions: [asked] } = await kept(name);
    const keep = await openKeep(name);
    await keep.shop({ shopId: '', deviceId: '' });
    await keep.ask({ ...asked!, id: TWO, n: asked!.n + 1 }, head!);
    keep.close();
    const { practice, ends, job, typings } = await tab(name);
    await practice.choose('last', practice.question()?.number ?? '');
    await few();
    expect([job(ONE)!.state, practice.question()?.id, typings(ONE)]).toEqual(['unsure', ONE, 0]);
    await practice.choose('last', practice.question()?.number ?? '');
    await ends(ONE, 'saved');
    expect(names(practice.files())).toEqual(['SAMPLE, ANA']);
    practice.close();
  });
});
