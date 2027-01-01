// The values of the shop: when they stand on the page, and what takes them away. docs/plan/CONTRACT.md, rules 13 to 15.
import type { JobInSnapshot, ReceiptView } from '@1994/contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import cases from '../../../../packages/contract/stories/receipts.json';
import { LetGo } from '../../src/app/now';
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
