// An old computer with an empty battery stands in another year. Its date says nothing about how long something of the shop still lasts.
import { expect, it, vi } from 'vitest';
import { open as question } from '../../src/desk/history/asked';
import { ran } from '../../src/app/useClock';
import { limited } from '../../src/phone/limit';
import { shopTime, steady } from '../../src/phone/serverTime';
import { mine } from './open-page';
import { phone, savedJob, settle, table, timers } from './real-line';

const HOUR = 3_600_000;
const NOW = Date.now();
const later = () => () => undefined;
/** A device whose date is wrong by `off`. `server`: what the shop says about the time. */
const device = (off: number, server?: () => number | undefined) => ({ now: () => Date.now() + off, later, server: server ?? (() => undefined) });
const inAnHour = () => new Date(NOW + HOUR).toISOString();
const OFF = [['three hours ahead', 3 * HOUR], ['ten years ahead', 87600 * HOUR], ['three hours behind', -3 * HOUR], ['in 1994', Date.parse('1994-01-04T09:00:00Z') - NOW]] as const;

/** The page reads the date itself when it opens. */
const withDate = (off: number) => { const real = Date.now.bind(Date); return vi.spyOn(Date, 'now').mockImplementation(() => real() + off); };

it.each(OFF)('the date is wrong (%s): a visitor who comes back gets the same shop and the same entries', async (_, off) => {
  const date = withDate(off);
  try {
    const { open, opened, all, database } = phone({ clock: device(0), ends: inAnHour });
    const first = open();
    await first.is('busy');
    const entry = mine(undefined, { shopId: opened[0] });
    database.read_job = async () => savedJob(entry);
    await first.save(entry);
    first.line.close();
    for (const visit of [1, 2]) {
      const next = open();
      await next.is('busy');
      expect(next.now.get(), `visit ${visit}`).toMatchObject({ shopId: opened[0], mine: [{ id: entry.id }] });
      expect(next.session.shop()?.shopId).toBe(opened[0]);
      next.line.close();
    }
    expect(opened, 'no second shop').toHaveLength(1);
    expect(all.get('1994:shop')).toContain(opened[0]);
  } finally { date.mockRestore(); }
});

it.each([401, 410])('the date says that the shop is over, and the shop says so too (%i): the next one is opened, and only then', async (no) => {
  const { open, opened, gate } = phone({ clock: device(0), ends: () => '2020-01-01T00:00:00Z' });
  const first = open();
  await first.is('busy');
  first.line.close();
  gate.door = async () => new Response(null, { status: no });
  const next = open();
  await vi.waitFor(() => expect(opened).toHaveLength(2));
  next.line.close();
});

it.each([['a broken door', async () => new Response(null, { status: 500 })], ['no network', async () => { throw new TypeError('offline'); }]] as const)('the date says that the shop is over, and nobody can say if that is so (%s): nothing goes, and no other shop is opened', async (_, door) => {
  const { open, opened, gate } = phone({ clock: device(0), ends: () => '2020-01-01T00:00:00Z' });
  const first = open();
  await first.is('busy');
  await first.save(mine(undefined, { shopId: opened[0] }));
  first.line.close();
  gate.door = door;
  const next = open();
  await next.is('lost');
  expect(opened).toHaveLength(1);
  expect(next.now.get().mine).toHaveLength(1);
  next.line.close();
});

it.each(OFF)('the date is wrong (%s): an undo that the shop does not have stays as long as its preview counts, and no longer', async (_, off) => {
  const at = Date.now() + off;
  for (const [until, left] of [[at + 60_000, 1], [at - 1, 0], [at + 2 * HOUR, 0], [undefined, 0]] as const) {
    const { open, opened, database } = phone({ clock: device(off), ends: inAnHour });
    const first = open();
    await first.is('busy');
    first.session.remember({ ...mine(undefined, { shopId: opened[0] }), id: 'a1b0f3c1-7a44-4d0b-9a55-0d6c1f2a9e99', kind: 'undo', of: 'b1b0f3c1-7a44-4d0b-9a55-0d6c1f2a9e99', values: {}, send: {}, tried: true, until });
    first.line.close();
    database.read_job = async () => null;
    const next = open();
    await next.is('busy');
    await settle();
    expect(next.session.mine(), `until ${until === undefined ? 'nobody knows' : until - at}`).toHaveLength(left);
    next.line.close();
  }
});

it('the time of the shop comes from its answers, and goes on when somebody sets the date here', async () => {
  await limited(new Response('{}', { headers: { Date: 'Mon, 04 Jan 2027 09:00:00 GMT' } }));
  const then = Date.parse('2027-01-04T09:00:00Z');
  expect(shopTime()! - then).toBeLessThan(1000);
  const date = withDate(-3 * HOUR);
  try { expect(Math.abs(shopTime()! - then)).toBeLessThan(1000); } finally { date.mockRestore(); }
  // Set forward, and that looks like a computer that slept: nothing lasts longer by it, and the next answer puts it right.
  expect(shopTime()! - then).toBeGreaterThan(2 * HOUR);
  await limited(new Response('{}', { headers: { Date: 'Mon, 04 Jan 2027 09:00:00 GMT' } }));
  // An answer that does not say it changes nothing.
  for (const headers of [undefined, { Date: 'yesterday' }]) await limited(new Response('{}', { headers }));
  expect(Math.abs(shopTime()! - then)).toBeLessThan(1000);
});

it('what is counted for a person does not jump when the date is set right', () => {
  const [from, still] = [ran(), steady()];
  const date = withDate(300000 * HOUR);
  try { expect(ran() - from).toBeLessThan(1000); expect(steady()).toBeGreaterThan(still); } finally { date.mockRestore(); }
});

it('somebody sets the date forward while the power comes back: the page goes on asking until the old computer runs', async () => {
  const cutId = crypto.randomUUID();
  const time = timers();
  let [off, state] = [0, 'stopped'];
  const { open } = phone({ computer: true, clock: { ...time, now: () => time.now() + off, steady: time.now }, cut: async (url) =>
    (url.endsWith('/cut') ? Response.json({ cutId }, { status: 202 }) : Response.json({ cutId, state })) });
  const { line, hear, now } = open();
  await hear(table([], 7));
  await line.cut(question(now.get(), 'cut', 'now')!);
  expect(now.get()).toMatchObject({ cut: 'stopped' });
  off = HOUR;
  await time.pass(1000);
  expect(now.get()).toMatchObject({ cut: 'stopped' });
  state = 'ready';
  await time.pass(1000);
  expect(now.get()).toMatchObject({ cut: 'ready' });
  line.close();
});
