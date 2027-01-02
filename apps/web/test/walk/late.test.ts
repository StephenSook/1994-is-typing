// What sleeps, and what comes late: a wait, a no of the door, a picture, an answer, and an entry at the end of a long list. docs/plan/CONTRACT.md, rules 9, 10, 15 and 16.
import { expect, it, vi } from 'vitest';
import { begin, calls, each, picture, saved } from './ours';
import type { Wild } from './world';

const on = each(false);

it.each([10, 60])('a question fails while nobody looks, and %i minutes later its wait is no longer than it was', async (minutes) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.plan.push({ name: 'read_job', status: 503, ms: 3000 });
  await w.does(() => { void w.tab.line.read(id).catch(() => undefined); });
  await w.pass(100);
  await w.looks(false);
  await w.pass(5000);
  vi.setSystemTime(Date.now() + minutes * 60000);
  const from = w.log.length;
  await w.looks(true);
  await w.pass(2000);
  expect(calls(w, 'read_job', from)).toBeGreaterThan(0);
  expect(w.says(id).key).toBe('saved');
});

it('the first shop does not come, a search is tried meanwhile, and the line opens all the same', async () => {
  const { w } = on;
  w.plan.push({ name: 'open_guest_shop', status: 503, ms: 2000 });
  w.open(); await w.quiet();
  let no: unknown;
  await w.does(() => { void w.tab.line.find('customer', 'ANN').catch((error: unknown) => { no = error; }); });
  await w.pass(1000);
  await w.does(() => { void w.tab.line.find('customer', 'ANN').catch(() => undefined); });
  expect(no).toBeInstanceOf(Error);
  await w.pass(5000);
  expect(w.tab.now.get().link).toBe('open');
  expect(calls(w, 'open_guest_shop')).toBe(2);
});

it.each([403, 410])('the door says %i, and that comes late: after other rights, and after the next line', async (status) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.plan.push({ name: 'door', status, ms: 4000 });
  await w.breaks();
  await w.pass(1000);
  w.shop.rights++;
  await w.does(() => { void w.tab.line.read(id).catch(() => undefined); });
  await w.does(() => w.tab.phone.again());
  await w.pass(2000);
  expect(w.tab.now.get()).toMatchObject({ link: 'open', valuesShown: true });
  const { lines } = w;
  const seen: boolean[] = [];
  await w.pass(2500, () => seen.push(w.tab.now.get().valuesShown), 50);
  expect(seen).toContain(false);
  if (status === 410) { expect(w.tab.now.get().link).toBe('ended'); return; }
  // The line is given up, and a picture of the next one brings the right back.
  expect(w.lines).toBe(lines + 1);
  await w.pass(3000);
  expect(w.tab.now.get()).toMatchObject({ link: 'open', valuesShown: true });
});

it.each(['the browser says nothing of it', 'the page was hidden'])('the computer sleeps before the first picture is read: that picture says nothing ten minutes later (%s)', async (how) => {
  const { w } = on;
  await begin(w);
  w.latency = () => 3000;
  await w.breaks();
  for (let i = 0; i < 80 && !w.tab.socket!.open; i++) await w.pass(100);
  await w.pass(200);
  expect(w.tab.now.get().page?.live).toBe(false);
  const socket = w.tab.socket!;
  if (how === 'the page was hidden') await w.looks(false);
  vi.setSystemTime(Date.now() + 600000);
  const late = { ...picture(w), shopId: w.shop.id, fence: 2, seq: 1 };
  await w.does(() => (socket as Wild).onmessage.call(socket, new MessageEvent('message', { data: JSON.stringify(late) })));
  expect(w.tab.now.get().valuesShown).toBe(false);
  expect(w.tab.now.get().page?.live).toBe(false);
  w.latency = () => 50;
  await w.looks(true);
  await w.pass(5000);
  expect(w.tab.now.get()).toMatchObject({ link: 'open', valuesShown: true });
});

it.each(['refused', 'unsure', 'waiting'] as const)('an open entry stays in the list behind twelve newer ones, and its end is heard: %s', async (end) => {
  const { w } = on;
  await begin(w);
  const id = (await w.save('ANN ONE'))!;
  await w.pass(1000);
  for (let i = 0; i < 14; i++) await saved(w, `EVA ${i}`);
  if (end !== 'waiting') await w.run(id, end);
  await w.pass(2000);
  expect(w.says(id).key).toBe(end);
  await w.reload(); await w.pass(3000);
  const ids = w.tab.session.mine().map((e) => e.id);
  expect(ids).toContain(id);
  expect(w.says(id).key).toBe(end);
  // The others are surely saved, so they make room.
  expect(ids).toHaveLength(13);
});
it('an entry that was refused makes room when the person changed it and sent its words again', async () => {
  const { w } = on;
  await begin(w);
  const id = (await w.save('ANN ONE'))!;
  await w.pass(1000); await w.run(id, 'refused'); await w.pass(500);
  await w.does(() => w.tab.phone.changeIt());
  await w.does(() => w.tab.phone.save());
  const next = w.tab.phone.entry!.id;
  await w.pass(1000); await w.run(next, 'refused');
  for (let i = 0; i < 13; i++) await saved(w, `EVA ${i}`);
  const ids = w.tab.session.mine().map((e) => e.id);
  expect([ids.includes(id), ids.includes(next)]).toEqual([false, true]);
});

it('a database that stays behind the line is asked again at once, and then with growing waits', async () => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.latency = () => 50;
  w.answer = (name, a: Wild) => (name === 'read_job' && a.data ? { ...a, data: { ...a.data, state: 'checking', stateVersion: a.data.stateVersion - 1, receipt: undefined } } : a);
  const from = w.log.length;
  await w.breaks();
  for (let i = 0; i < 60 && !calls(w, 'read_job', from); i++) await w.pass(50);
  await w.pass(150);
  expect(calls(w, 'read_job', from)).toBe(2);
  await w.pass(9700);
  expect(calls(w, 'read_job', from)).toBeGreaterThan(4);
  expect(calls(w, 'read_job', from)).toBeLessThan(10);
  expect(w.says(id).key).toBe('saved_at');
  // It caught up, and nobody waits longer than rule 10 says.
  w.answer = (_, a) => a;
  await w.pass(31000, undefined, 250);
  expect(w.says(id).key).toBe('saved');
});
it('a late "no such number" is no answer: it is asked again at once, and the entry is not given up', async () => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  let nulls = 1;
  w.answer = (name, a: Wild) => (name === 'read_job' && nulls-- > 0 ? { data: null, error: null } : a);
  w.plan.push({ name: 'read_job', ms: 2000 });
  await w.does(() => { void w.tab.line.read(id); });
  await w.pass(1000);
  const from = w.log.length;
  await w.breaks();
  await w.pass(1900);
  expect(calls(w, 'read_job', from)).toBe(2);
  expect(w.says(id).key).toBe('saved');
  expect(w.tab.session.mine()[0]!.gone).toBeFalsy();
});

it.each([10, 60])('a question fails after %i minutes away, just before the page hears that somebody looks again: its wait is a wait of rule 10', async (minutes) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.plan.push({ name: 'read_job', status: 503, ms: 3000 });
  await w.does(() => { void w.tab.line.read(id).catch(() => undefined); });
  await w.pass(100);
  await w.looks(false);
  vi.setSystemTime(Date.now() + minutes * 60000);
  // The timers of a device that slept run first, and its events come after them.
  await w.pass(3500);
  const from = w.log.length;
  expect(w.log.some((l) => l.t === 'no' && l.name === 'read_job')).toBe(true);
  await w.looks(true);
  await w.pass(2000);
  expect(calls(w, 'read_job', from)).toBeGreaterThan(0);
  expect(w.says(id).key).toBe('saved');
});

it('twenty entries that nobody typed yet, and a reload: each one is there and comes to its end', async () => {
  const { w } = on;
  await begin(w);
  const ids: string[] = [];
  for (let i = 0; i < 20; i++) { ids.push((await w.save(`ANN ${i}`))!); await w.pass(300); }
  await w.pass(2000);
  await w.reload();
  await w.pass(3000);
  const mine = new Set(w.tab.session.mine().map((m) => m.id));
  expect(ids.filter((id) => !mine.has(id))).toEqual([]);
  for (const id of ids) await w.run(id);
  await w.does(() => w.tab.phone.another());
  await w.does(() => w.tab.phone.showAll());
  await w.pass(60000, undefined, 500);
  expect(new Set(w.tab.now.get().mine.map((m) => w.says(m.id).key))).toEqual(new Set(['saved']));
});

it('an answer comes after its 25 seconds, and the shop had said "no such number" meanwhile: it is asked once more, so "Waiting" does not stand there without end', async () => {
  const { w } = on;
  await begin(w);
  const id = (await w.save('ANN ONE'))!;
  await w.pass(1000);
  w.plan.push({ name: 'read_job', ms: 29000 });
  await w.breaks();
  await w.pass(100);
  await w.does(() => { void w.tab.line.read(id).catch(() => undefined); });
  await w.pass(200);
  w.shop.jobs.delete(id);
  await w.pass(28000, undefined, 250);
  expect(w.says(id).key).toBe('unsure');
  const from = w.log.length;
  let back = 0;
  await w.pass(10000, () => { if (w.says(id).key !== 'unsure') back += 250; }, 250);
  expect(w.log.slice(from).some((l) => l.t === 'answer' && l.id === id), 'the late one came').toBe(true);
  expect(back).toBeLessThanOrEqual(1000);
  expect(w.says(id).key).toBe('unsure');
});
