// An answer of the database can be older than what the machine already said. Then it counts for nothing.
import { expect, it, vi } from 'vitest';
import type { JobInSnapshot } from '@1994/contract';
import { jobOf } from '../../src/app/now';
import { recorded } from '../phone/recorded';
import { ID, mine } from './open-page';
import { phone, table, waitingJob } from './real-line';

const saved = (recorded('events/job-saved') as { receipt: NonNullable<JobInSnapshot['receipt']> }).receipt;
const job = (state: JobInSnapshot['state'], stateVersion: number, more: Partial<JobInSnapshot> = {}): JobInSnapshot => ({ id: ID, kind: 'add', state, stateVersion, ...more });
const savedAt = (rev: number, stateVersion: number) => job('saved', stateVersion, { receipt: { ...saved, jobId: ID, rev } });
/** An answer that the test lets go when it wants. */
const held = <T>() => { let give!: (value: T) => void; const promise = new Promise<T>((done) => { give = done; }); return { promise, give }; };

async function open() {
  const all = phone({ computer: true });
  const page = all.open();
  const known = () => jobOf(page.now.get(), ID);
  await page.hear(table([], 8));
  return { ...all, ...page, known };
}

it('a saved answer that was on its way while the entry was undone does not come back', async () => {
  const { database, hear, line, now, known } = await open();
  await hear(table([savedAt(8, 4)], 8, 9));
  const late = held<JobInSnapshot>();
  database.read_job = vi.fn().mockReturnValueOnce(late.promise).mockResolvedValue(job('undone', 5));
  const reading = line.read(ID);
  await vi.waitFor(() => expect(database.read_job).toHaveBeenCalledOnce());
  await hear({ t: 'job', headRev: 9, ...job('undone', 5) } as never, table([], 9, 10));
  late.give(savedAt(8, 4));
  await reading;
  expect(known()?.state).toBe('undone');
  expect(now.get().page!.jobs.get(ID)?.state).toBe('undone');
  line.close();
});

it('an answer that crossed a new book is asked again, also when the machine never named the entry', async () => {
  const { database, hear, line, known } = await open();
  const late = held<JobInSnapshot>();
  database.read_job = vi.fn().mockReturnValueOnce(late.promise).mockResolvedValue(job('undone', 5));
  const reading = line.read(ID);
  await vi.waitFor(() => expect(database.read_job).toHaveBeenCalledOnce());
  await hear(table([], 9));
  late.give(savedAt(8, 4));
  await reading;
  expect(database.read_job).toHaveBeenCalledTimes(2);
  expect(known()?.state).toBe('undone');
  line.close();
});

it('an answer that is older than a message about its entry does not take the newer state back', async () => {
  const { database, hear, line, known } = await open();
  const late = held<JobInSnapshot>();
  database.read_job = vi.fn().mockReturnValueOnce(late.promise).mockResolvedValue(job('refused', 6, { reason: 'NO' }));
  const first = line.read(ID);
  await vi.waitFor(() => expect(database.read_job).toHaveBeenCalledTimes(1));
  await hear({ t: 'job', headRev: 8, ...job('refused', 6, { reason: 'NO' }) } as never);
  late.give(job('typing', 2));
  await first;
  expect(known()).toMatchObject({ state: 'refused', stateVersion: 6 });
  line.close();
});

it('the first answer about an entry does not come back when the machine no longer lists it', async () => {
  const { hear, save, now, line, known, opened } = await open();
  await save(mine(undefined, { shopId: opened[0] }));
  await vi.waitFor(() => expect(known()?.state).toBe('waiting'));
  await hear({ t: 'job', headRev: 8, ...job('refused', 5, { reason: 'NO' }) } as never);
  expect(known()?.state).toBe('refused');
  await hear(table([], 8, 11));
  // The entry was over. So a picture that leaves it out changes nothing, also when the book went on, and the first answer does not come back.
  expect(known()?.state).toBe('refused');
  await hear(table([], 9, 12));
  expect([known()?.state, now.get().page!.jobs.get(ID)?.stateVersion]).toEqual(['refused', 5]);
  line.close();
});

it('a newer answer goes before what the machine said earlier', async () => {
  const { database, hear, line, now, known } = await open();
  await hear(table([waitingJob({ id: ID, kind: 'add' })], 8, 9));
  database.read_job = async () => job('undone', 7);
  await line.read(ID);
  expect(known()?.state).toBe('undone');
  expect(now.get().page!.jobs.get(ID)?.state).toBe('undone');
  line.close();
});

it('a new line keeps what was known, so an old picture of the shop is not believed', async () => {
  const { hear, newSocket, line, known } = await open();
  await hear(table([savedAt(8, 4)], 8, 9), { t: 'job', headRev: 9, ...job('undone', 5) } as never, table([job('undone', 5)], 9, 10));
  await newSocket();
  await hear(table([savedAt(8, 4)], 8, 9));
  // Saved without its receipt is "checking again".
  expect(known()?.receipt).toBeUndefined();
  line.close();
});

it('an answer of the shop before is not put on the page of the next one', async () => {
  const { database, line, end, now, opened, known } = await open();
  const late = held<JobInSnapshot>();
  database.read_job = vi.fn().mockReturnValueOnce(late.promise);
  const reading = line.read(ID).catch((error: Error) => error.message);
  await vi.waitFor(() => expect(database.read_job).toHaveBeenCalledOnce());
  await end();
  line.again();
  await vi.waitFor(() => expect(now.get().shopId).toBe(opened[1]));
  late.give(savedAt(8, 4));
  await reading;
  expect(known()).toBeUndefined();
  line.close();
});
