// The shop said Saved, and later it says that it has no such number. The page says no more than is known.
import { expect, it, vi } from 'vitest';
import { sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { loadWords } from '../../src/words';
import { receiptFor } from '../../src/draft-assets/recorded';
import { ID, mine } from './open-page';
import { phone, table, waitingJob } from './real-line';
import { notTaken } from '../not-taken';

const words = await loadWords('en');
type Page = ReturnType<ReturnType<typeof phone>['open']>;
const said = ({ now }: Page) => statusOf(now.get(), ID, words, sccv);

async function saved() {
  const all = phone({ computer: true });
  const page = all.open();
  const receipt = { ...receiptFor(ID, mine().send), rev: 8 };
  const job = { ...waitingJob({ id: ID, kind: 'add' }), state: 'saved', stateVersion: 4, queuePosition: undefined, receipt } as never;
  await page.hear(table([], 7));
  await page.save(mine());
  await vi.waitFor(() => expect(all.sentTo()).toHaveLength(1));
  await page.hear(table([job], 8));
  expect(said(page).key).toBe('saved');
  return { ...all, page, job };
}

it('a living shop that no longer knows a saved entry: nobody says Saved, and nobody says that it was not typed', async () => {
  const { page, open, database, sentTo, job } = await saved();
  database.read_job = async () => null;
  expect(await page.line.read(ID)).toBe(false);
  expect(said(page)).toMatchObject({ key: 'unsure', title: 'Could not tell' });
  expect(notTaken(page.session.entries())).toEqual({ never: 0, unknown: 1, refused: 0 });
  // The machine tells its old list again. The same after a reload, also when nobody names it.
  await page.hear(table([job], 8, 9));
  expect(said(page).key).toBe('unsure');
  page.line.close();
  const next = open();
  await next.hear(table([], 8, 10));
  await next.line.read(ID);
  expect(said(next).key).toBe('unsure');
  await next.look();
  expect(sentTo(), 'it never goes out again by itself').toHaveLength(1);
  // A shop that has it is always the newer word.
  database.read_job = async () => job;
  expect(await next.line.read(ID)).toBe(true);
  expect(said(next).key).toBe('saved');
  next.line.close();
});

it('a shop that has ended says so: nothing of it stays on the page, and what was proven is saved all the same', async () => {
  const { page, database } = await saved();
  database.read_job = async () => { throw { status: 410, code: 'SHOP_ENDED' }; };
  await expect(page.line.read(ID)).rejects.toThrow();
  expect(page.now.get().link).toBe('ended');
  expect(page.now.get().page).toBeNull();
  expect(said(page)).toMatchObject({ key: 'saved_at', marked: true });
  expect(page.session.mine().find((e) => e.id === ID)).not.toMatchObject({ refused: true });
  page.line.close();
});

it('an entry that the machine named, and that the shop then does not find, does not go out again by itself', async () => {
  const { open, database, sentTo } = phone({ computer: true });
  const page = open();
  await page.hear(table([], 7));
  database.add_job = async () => { throw { code: '', status: 0 }; };
  await page.save(mine()).catch(() => undefined);
  await vi.waitFor(() => expect(sentTo()).toHaveLength(1));
  database.read_job = async () => null;
  await page.hear(table([waitingJob({ id: ID, kind: 'add' })], 7));
  expect(page.session.mine().find((e) => e.id === ID)).toMatchObject({ taken: true });
  page.line.close();
  const next = open();
  await vi.waitFor(() => expect(next.session.mine().find((e) => e.id === ID)).toMatchObject({ gone: true }));
  await next.look();
  expect(sentTo()).toHaveLength(1);
  expect(said(next).title).toBe('Could not tell');
  next.line.close();
});

it('an entry that is still on its way when the line is changed goes again only under its own number, and nobody says that it was refused', async () => {
  const { open, database, sentTo } = phone({ computer: true });
  const page = open();
  await page.hear(table([], 7));
  const job = waitingJob({ id: ID, kind: 'add' });
  let arrived = false;
  let arrive!: () => void;
  database.add_job = () => new Promise((done) => { arrive = () => { arrived = true; done(job); }; });
  const asked = vi.fn(async () => (arrived ? job : null));
  database.read_job = asked as never;
  void page.save(mine()).catch(() => undefined);
  await vi.waitFor(() => expect(sentTo()).toHaveLength(1));
  page.line.close();
  const next = open();
  await next.hear(table([], 7));
  await new Promise((done) => { setTimeout(done, 50); });
  // Nobody was told that the shop does not have it, because that is not known.
  expect(next.session.mine().find((e) => e.id === ID)).not.toMatchObject({ refused: true });
  arrive();
  await vi.waitFor(() => expect(next.session.mine().find((e) => e.id === ID)).toMatchObject({ taken: true }));
  // The shop did not know it yet, so it went once more, and always under its own number.
  expect(new Set(sentTo().map(({ id }) => id))).toEqual(new Set([ID]));
  next.line.close();
});

it('the shop took it, and ends before the page asks once more: nobody knows what became of it, and nobody says that it was refused', async () => {
  const { open, database } = phone({ computer: true });
  const page = open();
  await page.hear(table([], 7));
  const job = waitingJob({ id: ID, kind: 'add' });
  let arrive!: () => void;
  database.add_job = () => new Promise((done) => { arrive = () => done({ ...job, state: 'saved', stateVersion: 4, queuePosition: undefined } as never); });
  database.read_job = async () => { throw { status: 410, code: 'SHOP_ENDED' }; };
  void page.save(mine()).catch(() => undefined);
  await vi.waitFor(() => expect(arrive).toBeTruthy());
  // The book goes on while the answer is on its way, so the page asks again. By then the shop is over.
  await page.hear(table([], 8, 9));
  arrive();
  await vi.waitFor(() => expect(said(page)).toMatchObject({ key: 'unknown', title: 'Could not tell' }));
  expect(page.session.mine().find((e) => e.id === ID)).not.toMatchObject({ refused: true });
  page.line.close();
});

it('the question that would end the doubt got no answer: it is asked again after a while, and then the page says Saved', async () => {
  const { page, database, job } = await saved();
  database.read_job = async () => null;
  expect(await page.line.read(ID)).toBe(false);
  let broken = true;
  database.read_job = async () => { if (broken) throw { code: '', status: 0 }; return job; };
  await page.newSocket();
  await page.hear(table([{ ...(job as object), stateVersion: 5 } as never], 8, 9));
  await new Promise((done) => { setTimeout(done, 20); });
  // The machine names it again, so the shop has it. But nobody has proven it.
  expect(said(page).key).toBe('checking');
  broken = false;
  database.read_job = async () => ({ ...(job as object), stateVersion: 5 }) as never;
  await page.after(500);
  await vi.waitFor(() => expect(said(page).key).toBe('saved'));
  page.line.close();
});

it('an old no counts once: when the shop has named the entry since, the next look at the line takes nothing away', async () => {
  const { page, database, job } = await (async () => {
    const all = phone({ computer: true });
    const page = all.open();
    await page.hear(table([], 7));
    all.database.add_job = async () => { throw { status: 400, code: 'P0001' }; };
    await page.save(mine());
    await vi.waitFor(() => expect(said(page).key).toBe('dropped'));
    const job = { ...waitingJob({ id: ID, kind: 'add' }), state: 'saved', stateVersion: 4, queuePosition: undefined, receipt: { ...receiptFor(ID, mine().send), rev: 8 } } as never;
    return { ...all, page, job };
  })();
  // An earlier send was slow, and arrived after that no.
  database.read_job = async () => job;
  await page.hear(table([job], 8));
  await page.line.read(ID);
  expect(said(page).key).toBe('saved');
  // Another entry goes through the line, and the page looks at all that is in it.
  await page.save(mine(undefined, { id: crypto.randomUUID() }));
  await vi.waitFor(() => expect(page.now.get().failed.size).toBe(2));
  expect(said(page).key).toBe('saved');
  page.line.close();
});
