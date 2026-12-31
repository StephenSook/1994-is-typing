import { expect, it, vi } from 'vitest';
import { openLine } from '../../src/app/line';
import { atRest, openNow } from '../../src/app/now';
import { goesByItself } from '../../src/app/whichShop';
import { openSession, type Mine, type Store } from '../../src/session';
import { mine } from './open-page';

const LATER = '2099-01-01T00:00:00Z';

/** A phone with the real line. Every guest shop that it asks for is a new one, and the test can end a shop. */
function phone() {
  const all = new Map<string, string>();
  const store: Store = { getItem: (n) => all.get(n) ?? null, setItem: (n, v) => void all.set(n, v), removeItem: (n) => void all.delete(n) };
  const opened: string[] = [];
  const over = new Set<string>();
  const calls: [string, Record<string, unknown>][] = [];
  const rpc = async (name: string, args: Record<string, unknown>) => {
    if (name === 'open_guest_shop') {
      opened.push(crypto.randomUUID());
      return { data: { shopId: opened.at(-1), guestCredential: 'x'.repeat(24), endsAt: LATER }, error: null };
    }
    calls.push([name, args]);
    const job = (args as { job?: { id: string; kind: string } }).job;
    return { data: job ? { id: job.id, kind: job.kind, state: 'waiting', stateVersion: 1, queuePosition: 0 } : [], error: null };
  };
  // No computer is free, so nothing but the shops matters here.
  const request = async (url: string, init: RequestInit) => {
    const { shopId } = JSON.parse(String(init.body)) as { shopId: string };
    if (over.has(shopId)) return new Response(null, { status: 410 });
    return url.endsWith('/door') ? Response.json({ source: 'practice', reason: 'full' }, { status: 503 }) : Response.json({ state: 'starting' }, { status: 202 });
  };
  function open() {
    const session = openSession(() => store);
    const now = openNow(atRest(true, session.mine(), session.waiting().length));
    const line = openLine({
      addresses: { url: '', key: '', gate: 'https://gate.example' }, session, now, form: { id: 'customer', version: 1, fields: [] } as never,
      rpc, request, Socket: vi.fn() as never, clock: { now: Date.now, later: () => () => undefined },
    });
    const is = (link: string) => vi.waitFor(() => expect(now.get().link).toBe(link));
    /** What the page does with a tap on Save. */
    const save = async (entry: Mine) => { session.remember(entry); session.wait(entry); await line.send(entry); };
    const end = async () => { over.add(now.get().shopId!); line.again(); await is('ended'); };
    return { session, now, line, is, save, end };
  }
  const sentTo = () => calls.filter(([name]) => name === 'add_job').map(([, { job }]) => { const { id, shopId, kind } = job as Mine & { shopId: string }; return { id, shopId, kind }; });
  return { open, opened, calls, sentTo };
}
const row = { key: '7', rowVersion: 3, seenHash: 'a'.repeat(64) };

it('a new entry written before any shop goes to the first guest shop, once and with the same number', async () => {
  const { open, opened, sentTo } = phone();
  const first = open();
  const entry = mine();
  await first.save(entry);
  await first.is('busy');
  await vi.waitFor(() => expect(sentTo()).toEqual([{ id: entry.id, shopId: opened[0], kind: 'add' }]));
  expect(first.session.waiting()).toEqual([]);
  // From here on it belongs to that shop.
  expect(first.session.mine()[0]).toMatchObject({ id: entry.id, shopId: opened[0] });
  first.line.close();
  const again = open();
  await again.is('busy');
  expect(sentTo()).toHaveLength(1);
  again.line.close();
});

it.each(['in the same visit', 'after a reload'])('an edit written after the end of one shop never reaches the next: %s', async (when) => {
  const { open, opened, sentTo, calls } = phone();
  let page = open();
  await page.is('busy');
  const [a] = opened;
  await page.end();
  const edit = mine(undefined, { kind: 'edit', row, shopId: a });
  if (when === 'after a reload') {
    // The page dies right after the tap, before the line heard of it.
    page.session.remember(edit);
    page.session.wait(edit);
    page.line.close();
    page = open();
  } else {
    await page.save(edit);
    page.line.again();
  }
  await page.is('busy');
  await vi.waitFor(() => expect(opened).toHaveLength(2));
  await page.is('busy');
  expect(sentTo()).toEqual([]);
  // It waits for nothing any more, and the person can still see what it was.
  expect([page.session.waiting(), page.now.get().waiting]).toEqual([[], 0]);
  expect(page.now.get().mine[0]).toMatchObject({ kind: 'edit', shopId: a });
  // Nothing else of the old shop is asked of the new one.
  const old = page.now.get().mine[0]!;
  const asked = calls.length;
  await expect(page.line.previewUndo(old.id)).rejects.toThrow(/ended/);
  await expect(page.line.keepMine(old)).rejects.toThrow(/ended/);
  expect(calls).toHaveLength(asked);
  page.line.close();
});

it('a new entry of an ended shop does not go to the next one by itself either', async () => {
  const { open, opened, sentTo } = phone();
  const { is, end, save, line, now } = open();
  await is('busy');
  await end();
  await save(mine(undefined, { shopId: opened[0] }));
  line.again();
  await vi.waitFor(() => expect(now.get().shopId).toBe(opened[1]));
  await is('busy');
  expect(opened).toHaveLength(2);
  expect(sentTo()).toEqual([]);
  line.close();
});

it('what the old shop did take leaves the list with it', async () => {
  const { open, opened, sentTo } = phone();
  const { is, end, save, line, now } = open();
  await is('busy');
  await save(mine(undefined, { shopId: opened[0] }));
  await vi.waitFor(() => expect(sentTo()).toHaveLength(1));
  await end();
  expect(now.get().mine).toHaveLength(1);
  line.again();
  await vi.waitFor(() => expect(now.get().shopId).toBe(opened[1]));
  expect(now.get().mine).toEqual([]);
  line.close();
});

it('in a joined shop only what is written there goes out, and nothing from before', async () => {
  const { open, opened, sentTo } = phone();
  const before = open();
  await before.is('busy');
  await before.end();
  const old = mine(undefined, { shopId: opened[0] });
  before.session.remember(old);
  before.session.wait(old);
  before.line.close();
  const theirs = crypto.randomUUID();
  before.session.join({ shopId: theirs, guestCredential: 'y'.repeat(24), endsAt: LATER });
  const { session, is, now, save, line } = open();
  await is('busy');
  expect([opened.length, now.get().shopId, session.waiting()]).toEqual([1, theirs, []]);
  expect(sentTo()).toEqual([]);
  // Written on the page of that shop, so it is meant for it.
  const fresh = mine(undefined, { id: crypto.randomUUID(), shopId: theirs });
  await save(fresh);
  await vi.waitFor(() => expect(sentTo()).toEqual([{ id: fresh.id, shopId: theirs, kind: 'add' }]));
  line.close();
});

it('without a tap an entry goes only to its own shop, or from no shop to a guest shop', () => {
  const guest = { shopId: 'b', guest: true };
  const real = { shopId: 'b', guest: false };
  expect(goesByItself(mine(), guest)).toBe(true);
  expect(goesByItself(mine(), real)).toBe(false);
  expect(goesByItself(mine(undefined, { shopId: 'b' }), real)).toBe(true);
  expect(goesByItself(mine(undefined, { shopId: 'a' }), guest)).toBe(false);
  // A change of a record without a shop is from nowhere we know.
  expect(goesByItself(mine(undefined, { kind: 'edit', row }), guest)).toBe(false);
});
