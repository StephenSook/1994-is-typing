// A computer that sleeps. Its clocks stand still meanwhile, and not every browser says that it slept. docs/plan/CONTRACT.md, rules 4, 12 and 14.
import { expect, it, vi } from 'vitest';
import { calls, each, saved } from './ours';

const on = each();
/** So long after the wake the page may still not know that it slept. */
const WAKE = 300;

it.each([20, 600, 86400])('it sleeps for %i seconds with the page in sight, while an entry goes out: one entry, and it comes to its end', async (seconds) => {
  const { w } = on;
  w.plan.push({ name: 'add_job', ms: 3000 });
  const id = (await w.save('ANN ONE'))!;
  await w.pass(500);
  vi.setSystemTime(Date.now() + seconds * 1000);
  await w.pass(40000, undefined, 250);
  expect([w.shop.jobs.size, w.says(id).key]).toEqual([1, 'waiting']);
  await w.run(id);
  await w.pass(1000);
  expect(w.says(id).key).toBe('saved');
});

it.each(['the browser says nothing of it', 'the page was hidden'])('it sleeps for ten minutes with a saved entry open, and somebody took that back meanwhile: no plain Saved after the wake (%s)', async (how) => {
  const { w } = on;
  const id = await saved(w);
  const hidden = how === 'the page was hidden';
  if (hidden) await w.looks(false);
  w.tab.socket!.mute = true;
  w.move(w.shop, w.job(id)!, 'undone');
  vi.setSystemTime(Date.now() + 600000);
  if (hidden) await w.looks(true);
  let [t, plain, values] = [0, 0, 0];
  const from = w.log.length;
  const told = () => w.log.slice(from).some((l) => l.t === 'msg' || l.t === 'answer');
  await w.pass(40000, () => {
    t += 50;
    if (w.says(id).key === 'saved') plain = t;
    if (!told() && w.tab.phone.job?.receipt) values = t;
  }, 50);
  expect(w.says(id).key).toBe('undone');
  expect(plain, 'a line on which nothing came for 25 seconds is given up').toBeLessThanOrEqual(WAKE);
  expect(values, 'nobody confirmed the right to see them for more than 30 seconds').toBeLessThanOrEqual(WAKE);
});

it('it sleeps while there is no line: what the shop gave is gone right after the wake, because nobody confirmed the right to see it', async () => {
  const { w } = on;
  const id = await saved(w);
  for (const name of ['door', 'read_job']) w.plan.push({ name, lost: true, ms: 60000, always: true });
  await w.breaks();
  await w.pass(1000);
  expect([w.says(id).key, !!w.tab.phone.job?.receipt]).toEqual(['saved_at', true]);
  vi.setSystemTime(Date.now() + 600000);
  await w.pass(WAKE, undefined, 50);
  expect(w.tab.phone.job?.receipt).toBeUndefined();
  expect(w.tab.now.get().valuesShown).toBe(false);
});

it.each([50, 7000, 14000])('nothing sleeps, and the line is good: for 20 minutes it stays, and nobody asks the door or rings (the way takes %i ms)', async (ms) => {
  const { w } = on;
  const id = await saved(w);
  w.latency = () => ms;
  await w.pass(30000, undefined, 250);
  const [from, lines] = [w.log.length, w.lines];
  const seen = new Set<string>();
  await w.pass(1200000, () => seen.add(`${w.says(id).key} ${w.tab.now.get().valuesShown}`), 250);
  expect([w.lines - lines, calls(w, 'door', from), calls(w, 'wake', from)]).toEqual([0, 0, 0]);
  // Rule 13 allows one question when the words of the line begin to come so seldom.
  expect(calls(w, 'read_job', from)).toBeLessThanOrEqual(ms > 10000 ? 1 : 0);
  expect([...seen]).toEqual(['saved true']);
});

it('a hidden page lets its line go and asks for nothing, and it comes back when somebody looks', async () => {
  const { w } = on;
  await saved(w);
  await w.looks(false);
  await w.pass(60000, undefined, 250);
  const from = w.log.length;
  await w.pass(600000, undefined, 250);
  expect(w.log.slice(from).filter((l) => l.t === 'call')).toEqual([]);
  await w.looks(true);
  await w.pass(3000);
  expect(w.tab.now.get().link).toBe('open');
});
