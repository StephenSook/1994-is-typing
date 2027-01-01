// The values of the shop: when they stand on the page, and what takes them away. docs/plan/CONTRACT.md, rules 13 to 15.
import type { JobInSnapshot, ReceiptView } from '@1994/contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import cases from '../../../../packages/contract/stories/receipts.json';
import { atRest, inEpoch, letGo, LetGo, openNow } from '../../src/app/now';
import { openLine } from '../../src/app/line';
import { customer } from '../../src/app/programs/sccv';
import { sight } from '../../src/app/sight';
import { screen } from '../../src/draft-assets/recorded';
import type { Mine } from '../../src/session';
import { goneRow, LATER, phone, table, timers } from './real-line';

afterEach(() => vi.restoreAllMocks());
const first = cases[0]! as unknown as { sent: { values: Record<string, string> }; job: JobInSnapshot & { receipt: ReceiptView } };
const J = first.job;
const OTHERS = { ...J, id: '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e77', receipt: undefined };
const sent: Mine = { id: J.id, kind: 'add', formId: 'customer', formVersion: 1, values: first.sent.values, send: first.sent.values, taken: true, tried: true };
const row = { rev: 8, formId: 'customer', key: '23', rowVersion: 1, hash: 'a'.repeat(64), copy: 'c'.repeat(64), values: { name: 'ANN SAMPLE' } };
const no = (status: number, more: object = {}) => Object.assign(Error(String(status)), { status, code: 'X', ...more });
const quiet = () => undefined;

async function open() {
  const clock = timers();
  const all = phone({ computer: true, clock });
  const tab = all.open();
  await clock.settle();
  tab.session.remember({ ...sent, shopId: all.opened[0] });
  tab.now.set({ mine: tab.session.mine() });
  await tab.hear({ ...table([J, OTHERS], 8) }, screen('main-menu') as never);
  const see = () => {
    const now = tab.now.get();
    return { shown: now.valuesShown, receipts: [...now.page!.jobs.values()].filter((j) => j.receipt).length, others: now.page!.jobs.has(OTHERS.id), screen: !!now.page!.screen };
  };
  return { ...all, ...tab, clock, see };
}
const ALL = { shown: true, receipts: 1, others: true, screen: true };
const NONE = { shown: false, receipts: 0, others: false, screen: false };

describe('one place says if the values may stand there', () => {
  const at = () => { const clock = timers(); const hide = vi.fn(); return { clock, hide, right: sight({ steady: clock.now, later: clock.later, hide }) }; };
  it('a confirmation counts for 30 seconds from its question', async () => {
    const { clock, hide, right } = at();
    const asked = right.asks();
    await clock.pass(10000);
    expect(right.confirm(asked)).toBe(true);
    await clock.pass(19000);
    expect(hide).not.toHaveBeenCalled();
    await clock.pass(1000);
    expect(hide).toHaveBeenCalledOnce();
  });
  it('an older confirmation takes nothing away from a newer one, and one that is too old is none', async () => {
    const { clock, hide, right } = at();
    const old = right.asks();
    await clock.pass(20000);
    right.confirm();
    expect(right.confirm(old)).toBe(true);
    await clock.pass(29000);
    expect(hide).not.toHaveBeenCalled();
    await clock.pass(1000);
    expect(hide).toHaveBeenCalledOnce();
    expect(right.confirm(old)).toBe(false);
  });
  it('a page whose timers slept lets go of them as soon as somebody looks', () => {
    let now = 0;
    const hide = vi.fn();
    const right = sight({ steady: () => now, later: () => () => undefined, hide });
    right.confirm();
    now = 29999;
    right.look();
    expect(hide).not.toHaveBeenCalled();
    now = 30000;
    right.look();
    expect(hide).toHaveBeenCalledOnce();
  });
  it('after a no only a question from after it counts', async () => {
    const { hide, right } = at();
    right.confirm();
    const before = right.asks();
    right.refuse();
    expect(hide).toHaveBeenCalledOnce();
    expect(right.confirm(before)).toBe(false);
    expect(right.confirm(right.asks())).toBe(true);
  });
});

it('a line that says something every 10 seconds keeps them, and a silent one and a door that is away do not', async () => {
  const page = await open();
  expect(page.see()).toEqual(ALL);
  for (let n = 0; n < 6; n++) { await page.clock.pass(10000); await page.hear({ t: 'here' } as never); }
  expect(page.see()).toEqual(ALL);
  page.gate.door = async () => new Response(null, { status: 503 });
  page.database.read_job = async () => { throw no(503); };
  const { epoch, gone } = page.now.get();
  await page.clock.pass(29000);
  expect(page.see()).toMatchObject({ shown: true, receipts: 1 });
  await page.clock.pass(1000);
  expect(page.see()).toEqual(NONE);
  // Only the values go. What was asked for goes on.
  expect([page.now.get().epoch, page.now.get().gone]).toEqual([epoch, gone + 1]);
  page.line.close();
});
it('without a line an answer of the database in time shows them again, from the moment of its question', async () => {
  const page = await open();
  page.gate.door = async () => new Response(null, { status: 503 });
  page.database.read_job = async () => { throw no(503); };
  await page.clock.pass(40000);
  expect(page.see().shown).toBe(false);
  page.database.read_job = async () => J;
  await page.line.read(J.id);
  expect(page.see()).toMatchObject({ shown: true, receipts: 1 });
  page.line.close();
});
it.each(['read_job', 'find_records'])('a 403 to %s hides them at once and ends the line, and the first picture of the next one brings them back', async (name) => {
  const page = await open();
  const ask = () => (name === 'read_job' ? page.line.read(J.id) : page.line.find('customer', 'ann'));
  const fails = async () => { throw no(403); };
  if (name === 'read_job') page.database.read_job = fails; else page.others.find_records = fails;
  const [old] = page.sockets;
  await expect(ask()).rejects.toThrow();
  expect(page.see()).toEqual(NONE);
  expect(old!.close).toHaveBeenCalled();
  expect(page.now.get().link).not.toBe('ended');
  await vi.waitFor(() => expect(page.sockets).toHaveLength(2));
  page.skip();
  const s = page.sockets[1]!;
  s.onmessage!.call(s as unknown as WebSocket, new MessageEvent('message', { data: JSON.stringify({ ...table([J, OTHERS], 8, 9), shopId: page.now.get().shopId, fence: 2, seq: 1 }) }));
  expect(page.see()).toMatchObject({ shown: true, others: true });
  page.line.close();
});
it('a 403 that comes after the question was given up hides them too', async () => {
  const page = await open();
  let give: (error: Error) => void = quiet;
  page.database.read_job = () => new Promise((_, fail) => { give = fail; });
  void page.line.read(J.id).catch(quiet);
  for (let n = 0; n < 3; n++) { await page.clock.pass(9000); await page.hear({ t: 'here' } as never); }
  expect(page.see().shown).toBe(true);
  give(no(403));
  await page.clock.settle();
  expect(page.see()).toEqual(NONE);
  page.line.close();
});
it('a 403 to a wish is only the answer to that wish', async () => {
  const page = await open();
  page.others.request_undo = async () => { throw no(403); };
  page.others.preview_undo = async () => { throw no(403); };
  await expect(page.line.previewUndo(J.id)).rejects.toThrow();
  await expect(page.line.undo({ previewId: OTHERS.id, targetJobId: J.id, expectedHead: 8, gone: [{ ...goneRow, key: '23', before: { code: '23' } }], laterJobs: 0, endsAt: LATER })).rejects.toThrow();
  expect(page.see()).toEqual(ALL);
  page.line.close();
});
it.each([404, 408, 429, 500])('a %i is no answer, so nothing changes', async (status) => {
  const page = await open();
  page.database.read_job = async () => { throw no(status); };
  await page.line.read(J.id).catch(quiet);
  expect(page.see()).toEqual(ALL);
  page.line.close();
});
it.each([[403, false], [400, false], [404, true]])('a door that says %i does not end the shop', async (status, shown) => {
  const page = await open();
  page.gate.door = async () => new Response(null, { status });
  page.database.read_job = async () => { throw no(503); };
  page.line.again();
  await page.clock.settle();
  expect(page.now.get().link).toBe('lost');
  expect(page.see().shown).toBe(shown);
  page.line.close();
});
it('the page knows if the last thing that it heard was a no, or nothing at all', async () => {
  const page = await open();
  const now = () => { const { link, refused } = page.now.get(); return { link, refused }; };
  const { door } = page.gate;
  page.database.read_job = async () => { throw no(403); };
  page.gate.door = async () => new Response(null, { status: 403 });
  await page.line.read(J.id).catch(quiet);
  await page.clock.settle();
  expect(now()).toEqual({ link: 'lost', refused: true });
  // The network is gone as well. That is another reason, and it is the newer one.
  page.gate.door = async () => { throw new TypeError('no network'); };
  page.line.again();
  await page.clock.settle();
  expect(now()).toEqual({ link: 'lost', refused: false });
  page.gate.door = async () => new Response(null, { status: 403 });
  page.line.again();
  await page.clock.settle();
  expect(now().refused).toBe(true);
  page.gate.door = door;
  page.line.again();
  await page.clock.settle();
  await page.hear({ ...table([J], 8) }, screen('main-menu') as never);
  expect(page.see().shown).toBe(true);
  expect(now()).toEqual({ link: 'open', refused: false });
  page.line.close();
});
it.each([401, 410])('a %i to a question ends the session', async (status) => {
  const page = await open();
  page.database.read_job = async () => { throw no(status); };
  await page.line.read(J.id).catch(quiet);
  expect(page.now.get()).toMatchObject({ link: 'ended', valuesShown: false });
  page.line.close();
});
it.each(['403', 'other rights'])('a list of records that was asked for before %s is thrown away', async (what) => {
  const page = await open();
  let give: (rows: unknown) => void = quiet;
  page.others.find_records = () => new Promise((done) => { give = done; });
  const found = expect(page.line.find('customer', 'ann')).rejects.toThrow(LetGo);
  await page.clock.settle();
  if (what === '403') { page.database.read_job = async () => { throw no(403); }; await page.line.read(J.id).catch(quiet); page.database.read_job = async () => J; await page.line.read(J.id); } else await page.hear({ ...table([J], 8, 9), rightsVersion: 2 } as never);
  expect(page.now.get().valuesShown).toBe(true);
  give([row]);
  await found;
  page.line.close();
});
it('other rights take the values away, and a wish that is on its way goes on', async () => {
  const page = await open();
  let give: (job: unknown) => void = quiet;
  const waiting = (id: unknown) => ({ id, kind: 'undo', state: 'waiting', stateVersion: 1, queuePosition: 0, rightsVersion: 2 });
  page.others.request_undo = ({ request_id: id }) => new Promise((done) => { give = () => done(waiting(id)); });
  page.database.read_job = async (id) => waiting(id);
  const undo = page.line.undo({ previewId: OTHERS.id, targetJobId: J.id, expectedHead: 8, gone: [{ ...goneRow, key: '23', before: { code: '23' } }], laterJobs: 0, endsAt: LATER });
  await page.clock.settle();
  const { epoch, gone } = page.now.get();
  await page.hear({ ...table([J], 8, 9), rightsVersion: 2 } as never);
  expect([page.now.get().epoch, page.now.get().gone]).toEqual([epoch, gone + 1]);
  expect(page.see()).toMatchObject({ shown: true, others: false, screen: false });
  give(undefined);
  await undo;
  expect(page.now.get().mine.find((e) => e.kind === 'undo')).toMatchObject({ taken: true });
  page.line.close();
});

describe('a right that was taken away does not come back by the side door', () => {
  /** The newest line says something, with a number of its own. */
  const say = (page: Awaited<ReturnType<typeof open>>, seq: number, event: object) => { const s = page.sockets.at(-1)!; s.onmessage!.call(s as unknown as WebSocket, new MessageEvent('message', { data: JSON.stringify({ ...event, shopId: page.now.get().shopId, fence: 2, seq }) })); };
  const refused = async (page: Awaited<ReturnType<typeof open>>) => { page.database.read_job = async () => { throw no(403); }; await page.line.read(J.id).catch(quiet); page.database.read_job = async () => { throw no(503); }; };

  it('a first picture with lower rights is given up with its line, and confirms nothing', async () => {
    const page = await open();
    await page.hear({ ...table([J, OTHERS], 8, 9), rightsVersion: 2 } as never);
    await refused(page);
    await vi.waitFor(() => expect(page.sockets).toHaveLength(2));
    const old = page.sockets[1]!;
    say(page, 1, { ...table([J, OTHERS], 8, 10), rightsVersion: 1 });
    say(page, 2, { t: 'here' });
    expect(page.see()).toEqual(NONE);
    expect(old.close).toHaveBeenCalled();
    await page.clock.pass(1000);
    expect(page.sockets).toHaveLength(3);
    expect(page.see()).toEqual(NONE);
    say(page, 1, { ...table([J, OTHERS], 8, 10), rightsVersion: 2 });
    expect(page.see()).toMatchObject({ shown: true, others: true });
    page.line.close();
  });
  it('a question at the door from before the 403 opens no line, and the next one does', async () => {
    const page = await open();
    const doors: ((r: Response) => void)[] = [];
    page.gate.door = () => new Promise((done) => { doors.push(done); });
    const yes = () => Response.json({ source: 'aws', url: 'wss://machine.example/live', token: 'only-for-this-test', port: 8080, endsAt: LATER, sees: 'everything' });
    page.line.again();
    await page.clock.settle();
    expect(doors).toHaveLength(1);
    await refused(page);
    await page.clock.settle();
    expect(doors).toHaveLength(2);
    doors[0]!(yes());
    await page.clock.settle();
    expect(page.sockets).toHaveLength(1);
    doors[1]!(yes());
    await page.clock.settle();
    expect(page.sockets).toHaveLength(2);
    page.line.close();
  });
  it('a line without its first picture draws no screen, no bytes and no record', async () => {
    const page = await open();
    await refused(page);
    await vi.waitFor(() => expect(page.sockets).toHaveLength(2));
    say(page, 1, screen('main-menu'));
    say(page, 2, { t: 'bytes', file: 'CVBCLIEN.DBF', at: 1, hex: '53' });
    say(page, 3, { t: 'job', headRev: 8, ...J });
    expect(page.see()).toEqual(NONE);
    expect([page.now.get().page!.bytes, page.now.get().typed]).toEqual([undefined, undefined]);
    page.line.close();
  });
  it.each([['no longer', 'everything', 'no_screen'], ['again', 'no_screen', 'everything']] as const)('the door says that this person may see the screen %s: nothing from before stands there until the first picture', async (_, before, after) => {
    const page = await open();
    const door = (sees: string) => { page.gate.door = async () => Response.json({ source: 'aws', url: 'wss://machine.example/live', token: 'only-for-this-test', port: 8080, endsAt: LATER, sees }); };
    page.database.read_job = async () => { throw no(503); };
    door(before);
    page.line.again();
    await page.clock.settle();
    say(page, 1, table([J, OTHERS], 8, 9));
    say(page, 2, screen('main-menu'));
    say(page, 3, { t: 'box', jobId: J.id, key: 'name', phase: 'started' });
    expect(page.see()).toMatchObject({ shown: true, others: true, screen: before === 'everything' });
    expect(page.now.get().page!.boxes.size).toBe(1);
    door(after);
    page.line.again();
    await page.clock.settle();
    expect(page.sockets).toHaveLength(3);
    expect(page.see()).toEqual(NONE);
    expect([page.now.get().page!.boxes.size, page.now.get().page!.bytes, page.now.get().typed]).toEqual([0, undefined, undefined]);
    // An answer brings back the receipt that it has, and no screen and no entry of others.
    page.database.read_job = async () => J;
    await page.line.read(J.id);
    expect(page.see()).toEqual({ shown: true, receipts: 1, others: false, screen: false });
    page.line.close();
  });
  it('the first number of the rights comes with an answer: a picture with a lower one opens no line and confirms nothing', async () => {
    const clock = timers();
    const all = phone({ computer: true, clock });
    const page = { ...all, ...all.open(), clock } as unknown as Awaited<ReturnType<typeof open>>;
    await clock.settle();
    page.session.remember({ ...sent, shopId: all.opened[0] });
    page.now.set({ mine: page.session.mine() });
    page.database.read_job = async () => ({ ...J, rightsVersion: 5 });
    await page.line.read(J.id);
    expect(page.now.get().page!.rights).toBe(5);
    page.database.read_job = async () => { throw no(503); };
    await clock.pass(31000);
    await vi.waitFor(() => expect(page.sockets.length).toBeGreaterThan(0));
    const [lines, line] = [page.sockets.length, page.sockets.at(-1)!];
    expect(page.now.get().valuesShown).toBe(false);
    say(page, 1, { ...table([J, OTHERS], 8, 9), rightsVersion: 4 });
    expect(line.close).toHaveBeenCalled();
    expect([page.now.get().valuesShown, page.now.get().page!.live, page.now.get().page!.jobs.has(OTHERS.id), page.now.get().page!.rights]).toEqual([false, false, false, 5]);
    for (let n = 0; n < 30 && page.sockets.length === lines; n++) await clock.pass(1000);
    expect(page.sockets.length).toBeGreaterThan(lines);
    say(page, 1, { ...table([J, OTHERS], 8, 9), rightsVersion: 5 });
    expect(page.now.get()).toMatchObject({ valuesShown: true, page: { live: true } });
    page.line.close();
  });
  it('an answer under lower rights: its state counts, and its reason is neither shown nor compared', async () => {
    const page = await open();
    const said = (more: object) => { page.database.read_job = async () => ({ ...J, receipt: undefined, ...more }) as never; void page.line.read(J.id).catch(quiet); return page.clock.settle(); };
    const shown = () => { const { state, reason } = page.now.get().page!.jobs.get(J.id)!; return [state, reason]; };
    await page.hear({ ...table([J, OTHERS], 8, 9), rightsVersion: 2 } as never);
    await said({ state: 'refused', stateVersion: J.stateVersion + 1, reason: 'WRITTEN FOR OTHER EYES', rightsVersion: 1 });
    expect(shown()).toEqual(['refused', undefined]);
    await said({ state: 'refused', stateVersion: J.stateVersion + 1, reason: 'FOR THESE', rightsVersion: 2 });
    expect(shown()).toEqual(['refused', 'FOR THESE']);
    await said({ state: 'refused', stateVersion: J.stateVersion + 1, reason: 'WRITTEN FOR OTHER EYES', rightsVersion: 1 });
    expect(shown()).toEqual(['refused', 'FOR THESE']);
    page.line.close();
  });
});

it('a restore that was heard once takes nothing away after a restart, and one that was never heard does', async () => {
  const S = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e99';
  const restore = { id: S, kind: 'restore', state: 'saved', stateVersion: 4, receipt: { ...J.receipt, jobId: S, kind: 'restore', rev: 9, sameAsRev: 3, fields: [], hidden: [] } };
  for (const heard of [true, false]) {
    const clock = timers();
    const all = phone({ computer: true, clock });
    const first = all.open();
    await clock.settle();
    first.session.remember({ ...sent, shopId: all.opened[0] });
    first.now.set({ mine: first.session.mine() });
    await first.hear(table(heard ? [J, restore as never] : [J], 9));
    const proof = () => first.session.mine()[0]!.heard!.on;
    expect(proof()).toMatchObject({ at: clock.now() });
    first.line.close();
    all.database.read_job = async () => { throw no(503); };
    const next = all.open();
    await clock.settle();
    await next.hear(table([J, restore as never], 9));
    expect(typeof next.session.mine()[0]!.heard!.on === 'object', `heard before: ${heard}`).toBe(heard);
    next.line.close();
  }
});

it('a question from before the page let go counts for nothing, also when the page is in the same shop again', async () => {
  const store = openNow({ ...atRest(true, [], 0), shopId: J.id });
  let give!: (rows: string) => void;
  const before = expect(inEpoch(store, () => new Promise<string>((done) => { give = done; }))).rejects.toThrow(LetGo);
  store.set({ ...letGo(store.get()), shopId: undefined });
  store.set({ shopId: J.id });
  give('a record');
  await before;
  await expect(inEpoch(store, async () => 'a record')).resolves.toBe('a record');
});

it('a page that comes back from the practice copy has no line yet, so an answer after a 403 brings no value', async () => {
  const page = await open();
  page.line.close();
  // The practice copy gives the page back as it was when it was left.
  page.now.set({ ...letGo(page.now.get()), link: 'opening' });
  const give: (() => void)[] = [];
  page.database.read_job = () => new Promise((done) => { give.push(() => done(J)); });
  page.others.find_records = async () => { throw no(403); };
  page.gate.door = () => new Promise(() => undefined);
  const line = openLine({ ...page.stand, session: page.session, now: page.now, form: customer, onError: quiet, Socket: class { close = () => undefined; send = () => undefined; } as never });
  await page.clock.settle();
  void line.read(J.id).catch(quiet);
  await page.clock.settle();
  await line.find('customer', 'ann').catch(quiet);
  for (const answer of give) answer();
  await page.clock.settle();
  expect(give.length).toBeGreaterThan(0);
  expect(page.see()).toEqual(NONE);
  line.close();
});
