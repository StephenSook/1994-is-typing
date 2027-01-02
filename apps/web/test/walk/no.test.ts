// What a no of the shop does: it is not asked about without end, nothing stays stuck behind it, and it counts wherever it comes from.
import { expect, it, vi } from 'vitest';
import { begin, calls, changes, each, picture, saved, type World } from './ours';
import { noteOf } from './note';
import type { Wild } from './world';

const on = each(false);

it('every search for the open record is refused: each next one waits longer, and so does the line', async () => {
  const { w } = on;
  await begin(w);
  await changes(w);
  w.plan.push({ name: 'find_records', status: 403, code: '42501', always: true });
  w.shop.head++;
  w.change(w.shop, '23', { city: 'OLINDA' });
  const [from, { doors }, { lines }] = [w.log.length, { ...w.seen }, w];
  await w.pass(30000);
  const first = calls(w, 'find_records', from);
  expect(first).toBeGreaterThan(2);
  expect(first).toBeLessThan(9);
  expect(w.seen.doors - doors).toBeLessThan(9);
  expect(w.lines - lines).toBeLessThan(9);
  await w.pass(300000, undefined, 250);
  expect(calls(w, 'find_records', from) - first).toBeLessThan(12);
  // The right is back, and with it the record, without a tap. It is another one than the person saw, so they look at it first.
  w.plan.length = 0;
  await w.pass(61000, undefined, 250);
  expect(w.tab.phone.draft.newer?.values).toMatchObject({ city: 'OLINDA' });
  await w.does(() => w.tab.phone.openAgain());
  expect(w.tab.phone.draft.values).toMatchObject({ name: 'ANN B', city: 'OLINDA' });
});
it.each([403, 400])('every question about an entry is refused with %i: a line for each, and each later', async (status) => {
  const { w } = on;
  await begin(w);
  await saved(w);
  w.plan.push({ name: 'read_job', status, always: true });
  await w.breaks();
  const [{ lines }, from] = [w, w.log.length];
  await w.pass(60000, undefined, 250);
  expect(calls(w, 'read_job', from)).toBeLessThan(12);
  expect(w.lines - lines).toBeLessThan(12);
});
it('one no after a long quiet time opens the next line at once', async () => {
  const { w } = on;
  await begin(w);
  for (let i = 0; i < 2; i++) {
    const { lines } = w;
    w.plan.push({ name: 'find_records', status: 403 });
    await w.does(() => { void w.tab.phone.find('ANN'); });
    await w.pass(400);
    expect(w.lines).toBe(lines + 1);
    await w.pass(70000, undefined, 250);
    expect(w.tab.now.get().link).toBe('open');
  }
});

it('the search for the open record fails once: it is asked again by itself, and the words of the person go into it', async () => {
  const { w } = on;
  await begin(w);
  await changes(w);
  w.plan.push({ name: 'find_records', status: 503 });
  w.shop.rights++;
  await w.does(() => w.say(w.shop, picture(w)));
  await w.pass(300);
  expect(w.tab.phone.draft.bare).toBeTruthy();
  await w.pass(3000);
  expect(w.tab.phone.draft).toMatchObject({ values: { name: 'ANN B', city: 'RECIFE' }, row: { key: '23' } });
  expect(w.tab.phone.draft.bare).toBeUndefined();
});
it('the search fails for a long time: the phone says so, and "Try again" asks at once', async () => {
  const { w } = on;
  await begin(w);
  await changes(w);
  w.plan.push({ name: 'find_records', status: 503, always: true });
  w.shop.rights++;
  await w.does(() => w.say(w.shop, picture(w)));
  await w.pass(40000, undefined, 250);
  expect(await noteOf(w)).toMatch(/^That did not work\. Please try again\..*\[Try again\]/);
  w.plan.length = 0;
  const from = w.log.length;
  await w.does(() => w.tab.phone.readAgain());
  await w.pass(500);
  expect(calls(w, 'find_records', from)).toBe(1);
  expect(w.tab.phone.draft.bare).toBeUndefined();
  expect(await noteOf(w)).not.toContain('did not work');
});
it('without a network in the middle of a change, and then one bad answer: the change can be saved', async () => {
  const { w } = on;
  await begin(w);
  await changes(w);
  await w.online(false); await w.breaks(); await w.pass(40000, undefined, 500);
  w.plan.push({ name: 'find_records', status: 503 });
  await w.online(true); await w.pass(60000, undefined, 500);
  await w.does(() => w.tab.phone.save());
  await w.pass(1000);
  expect(w.tab.session.mine().map((m) => m.send)).toEqual([{ name: 'ANN B' }]);
});
it('another record waits for nothing that happened to the one before', async () => {
  const { w } = on;
  await begin(w);
  await changes(w);
  w.plan.push({ name: 'find_records', status: 503, always: true });
  w.shop.rights++;
  await w.does(() => w.say(w.shop, picture(w)));
  await w.pass(40000, undefined, 250);
  w.plan.length = 0;
  w.shop.records.set('24', { ...w.shop.records.get('23')!, key: '24', values: { code: '24', name: 'OTHER, EVA', postcode: '50010-000', state: 'PE' } });
  let found: Wild;
  await w.does(() => { void w.tab.phone.find('EVA').then((x) => { found = x; }); });
  await w.pass(300);
  await w.does(() => w.tab.phone.open(found.rows[0], found));
  const from = w.log.length;
  w.shop.head++;
  await w.does(() => w.change(w.shop, '23', { city: 'OLINDA' }));
  await w.pass(300);
  expect(calls(w, 'find_records', from)).toBe(1);
});

it.each([401, 410])('a %i to the ring for an entry ends the shop like every other one', async (status) => {
  const { w } = on;
  await begin(w);
  w.plan.push({ name: 'wake', status });
  const id = (await w.save('ANN ONE'))!;
  await w.pass(3000);
  expect(w.tab.now.get().link).toBe('ended');
  expect(w.says(id).key).toBe('unknown');
});
it('no machine is free, and the shop ends before the next try: nothing is asked for it any more', async () => {
  const { w } = on;
  await begin(w);
  const id = (await w.save('ANN ONE'))!;
  await w.pass(1000);
  w.door = { source: 'practice', reason: 'full' };
  await w.breaks(); await w.pass(2000);
  expect(w.tab.now.get().link).toBe('busy');
  w.shop.over = 410;
  await w.does(() => { void w.tab.line.ask(id).catch(() => undefined); });
  await w.pass(1000);
  const { doors } = { ...w.seen };
  await w.pass(70000, () => { expect(w.tab.now.get().link).toBe('ended'); });
  expect(w.seen.doors).toBe(doors);
});
it('there is no shop yet, and "Try again" asks for one at once', async () => {
  const { w } = on;
  w.plan.push({ name: 'open_guest_shop', status: 503, always: true });
  w.open(); await w.quiet(); await w.pass(40000, undefined, 500);
  expect(w.tab.now.get().link).toBe('lost');
  w.plan.length = 0;
  const from = w.log.length;
  await w.does(() => w.tab.phone.again());
  await w.pass(1000);
  expect(w.tab.now.get().link).toBe('open');
  await w.pass(40000, undefined, 500);
  // The try that was planned before does not come on top of it.
  expect(calls(w, 'open_guest_shop', from)).toBe(1);
});

it.each([
  [403, undefined, 'didNotWork', 1], [409, 'preview_failed', 'didNotWork', 1], [409, 'not_saved', 'undoCannot', 1], [409, 'book_moved', 'undoSlow', 60], [503, undefined, 'undoSlow', 60],
] as const)('a preview that is always refused ends, and says why: %s %s', async (status, details, says, most) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.plan.push({ name: 'preview_undo', status, details, code: 'PT409', always: true });
  const from = w.log.length;
  await w.does(() => { void w.tab.phone.previewUndo(id); });
  await w.pass(150000, undefined, 500);
  expect(w.tab.phone.trouble).toBe(says);
  expect(calls(w, 'preview_undo', from)).toBeLessThanOrEqual(most);
});
it.each(['no_preview', 'book_moved'])('a yes to a preview that is over takes nothing back, and the next preview can be taken: %s', async (details) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  const show = async () => { let seen: Wild; await w.does(() => { void w.tab.phone.previewUndo(id).then((x) => { seen = x; }); }); await w.pass(1000); return seen; };
  const yes = async (preview: Wild) => { let went: unknown; await w.does(() => { void w.tab.phone.undo(preview).then((x) => { went = x; }); }); await w.pass(1000); return went; };
  const first = await show();
  w.plan.push({ name: 'request_undo', status: 409, details, code: 'PT409' });
  expect([await yes(first), w.tab.phone.trouble, w.says(id).key]).toEqual([false, undefined, 'saved']);
  const next = await show();
  expect(next.previewId).not.toBe(first.previewId);
  expect(await yes(next)).toBe(true);
  expect([...w.shop.jobs.values()].filter((j) => j.kind === 'undo')).toHaveLength(1);
});

/** Every question about an entry is refused, until the longest wait for the next line has just begun. */
async function refusedLong(w: World) {
  w.plan.push({ name: 'read_job', status: 403, always: true });
  await w.breaks();
  await w.pass(150000, undefined, 500);
  const before = calls(w, 'door');
  for (let i = 0; i < 400 && calls(w, 'door') === before; i++) await w.pass(100);
  await w.pass(500);
  w.plan.length = 0;
}

it.each<[string, (w: World) => unknown]>([
  ['nothing', () => undefined],
  ['the network goes and comes', async (w) => { await w.online(false); await w.pass(5000); await w.online(true); }],
  ['nobody looks for a minute', async (w) => { await w.looks(false); await w.pass(60000, undefined, 500); await w.looks(true); }],
  ['the computer sleeps for an hour', () => vi.setSystemTime(Date.now() + 3600000)],
  ['"Try again"', (w) => w.does(() => w.tab.phone.again())],
  ['a reload', (w) => w.reload()],
])('in the longest wait after many a no all is well again: the line opens, and Saved comes back (%s)', async (_, happens) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  await refusedLong(w);
  await happens(w);
  let [t, open] = [0, 0];
  await w.pass(40000, () => { t += 250; const now = w.tab.now.get(); if (!open && now.link === 'open' && now.valuesShown) open = t; }, 250);
  expect(open).toBeGreaterThan(0);
  expect(open).toBeLessThanOrEqual(33000);
  expect(w.says(id).key).toBe('saved');
});

it('an entry that is written in the longest wait goes to the shop all the same', async () => {
  const { w } = on;
  await begin(w);
  await saved(w);
  await refusedLong(w);
  const two = (await w.save('ANN TWO'))!;
  await w.pass(2000);
  expect(w.job(two)?.state).toBe('waiting');
  await w.pass(35000, undefined, 250);
  await w.run(two);
  expect(w.says(two).key).toBe('saved');
});

it('the shop ends in the longest wait: the page says so, and asks for nothing more', async () => {
  const { w } = on;
  await begin(w);
  await saved(w);
  await refusedLong(w);
  for (const name of ['read_job', 'door', 'wake']) w.plan.push({ name, status: 410, always: true });
  await w.pass(35000, undefined, 250);
  expect(w.tab.now.get().link).toBe('ended');
  const from = w.log.length;
  await w.pass(60000, undefined, 500);
  expect([w.tab.now.get().link, calls(w, 'door', from), calls(w, 'read_job', from)]).toEqual(['ended', 0, 0]);
});
