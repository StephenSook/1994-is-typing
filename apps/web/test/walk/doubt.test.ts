// Plain Saved belongs to a line that is open, was heard within 25 seconds and whose picture is not missing. Each way to lose one of the three has a test
// here: the old word goes in the same moment, and only an answer to a later question brings it back. docs/plan/CONTRACT.md, rules 9 and 12.
import { expect, it, vi } from 'vitest';
import { calls, each, keys, picture, saved, type World } from './ours';

const on = each();
/** Somebody takes the entry back, and this page hears nothing of it. */
const undoneElsewhere = (w: World, id: string) => w.move(w.shop, w.job(id)!, 'undone', {}, true);
const hangs = (w: World) => w.plan.push({ name: 'read_job', lost: true, ms: 60000, always: true });
const sleeps = async (w: World, s: number) => { await w.looks(false); vi.setSystemTime(Date.now() + s * 1000); };

/** Each of these makes the line doubtful. Afterwards the page looks at the entry, and the database does not answer yet. */
const WAYS: [string, (w: World) => Promise<unknown>][] = [
  ['the network goes', (w) => w.online(false)],
  ['the network goes and comes back, and the old line is dead', async (w) => { w.tab.socket!.mute = true; await w.online(false); await w.pass(3000); await w.online(true); }],
  ['the network goes and comes back, and the old line lives', async (w) => { w.latency = () => 3000; await w.online(false); await w.online(true); }],
  ['a short sleep', async (w) => { w.latency = () => 3000; await sleeps(w, 10); await w.looks(true); }],
  ['a sleep of 28 seconds, and the old line is dead', async (w) => { w.tab.socket!.mute = true; await sleeps(w, 28); await w.looks(true); }],
  ['a sleep of ten minutes, and the old line is dead', async (w) => { w.tab.socket!.mute = true; await sleeps(w, 600); await w.looks(true); }],
  ['a sleep of ten minutes, and the old line lives', async (w) => { await sleeps(w, 600); await w.looks(true); }],
  ['a line that says nothing for 25 seconds', async (w) => { w.tab.socket!.mute = true; await w.pass(26000, undefined, 250); }],
  ['the line breaks', (w) => w.breaks()],
  ['the door is asked again', (w) => w.does(() => w.tab.line.again())],
  ['a message is lost', async (w) => { w.tab.socket!.seq++; await w.does(() => w.say(w.shop, { t: 'here' }, 0)); await w.pass(100); }],
  ['nobody can read a message', (w) => w.noise()],
  ['the machine stops', async (w) => { await w.does(() => w.say(w.shop, { t: 'power', state: 'stopped' }, 0)); await w.pass(100); }],
  ['an old picture', async (w) => { await w.does(() => w.say(w.shop, picture(w, { eventNo: 1, headRev: 1 }), 0)); await w.pass(100); }],
  ['a no to a question', async (w) => { w.plan.push({ name: 'find_records', status: 403 }); await w.does(() => { void w.tab.phone.find('ANN'); }); await w.pass(600); }],
  ['other rights', async (w) => { w.shop.rights++; await w.does(() => w.say(w.shop, picture(w), 0)); await w.pass(100); }],
  ['the practice copy and back', (w) => w.practises()],
];
it.each(WAYS)('no plain Saved after this, until an answer comes: %s', async (_, happens) => {
  const { w } = on;
  const id = await saved(w);
  undoneElsewhere(w, id);
  hangs(w);
  await happens(w);
  expect(w.says(id).key).not.toBe('saved');
  expect(w.tab.now.get().page?.proofs.get(id)).not.toHaveProperty('plain');
  const from = w.log.length;
  const words = await keys(w, id, 20000);
  expect(words).not.toContain('saved');
  // Without a network nobody asks. Else the entry has its question, whatever becomes of the picture.
  if (navigator.onLine) expect(w.log.slice(0, from).concat(w.log.slice(from)).filter((l) => l.t === 'ask').length).toBeGreaterThan(1);
  w.plan.length = 0;
  w.latency = () => 50;
  await w.online(true);
  await w.pass(60000, () => { expect(w.says(id).key).not.toBe('saved'); }, 250);
  expect(w.says(id).key).toBe('undone');
});
it.each(WAYS)('and when nothing had changed, the answer gives plain Saved back: %s', async (_, happens) => {
  const { w } = on;
  const id = await saved(w);
  await happens(w);
  w.latency = () => 50;
  await w.online(true);
  await w.pass(60000, undefined, 250);
  expect(w.says(id).key).toBe('saved');
});

it('the network comes back on a dead line: the truth is there after one answer, and not only with the next line', async () => {
  const { w } = on;
  const id = await saved(w);
  await w.online(false);
  w.tab.socket!.mute = true;
  undoneElsewhere(w, id);
  await w.pass(3000);
  await w.online(true);
  expect((await keys(w, id, 1000)).at(-1)).toBe('undone_at');
});
it('an answer that comes without a network gives no plain Saved, also when a picture was there before it', async () => {
  const { w } = on;
  const id = await saved(w);
  await w.breaks();
  w.plan.push({ name: 'read_job', ms: 4000, always: true });
  await w.pass(3000);
  await w.online(false);
  await w.does(() => w.say(w.shop, picture(w), 0));
  await w.pass(3000);
  w.tab.socket!.mute = true;
  await w.online(true);
  expect(await keys(w, id, 3000)).not.toContain('saved');
});
it('a word that waited in the socket while the page slept shows no value of the shop before the new picture', async () => {
  const { w } = on;
  await sleeps(w, 600);
  await w.looks(true);
  w.latency = () => 5000;
  w.say(w.shop, { t: 'bytes', file: 'CVBCLIEN.DBF', at: 1, hex: '41' }, 0);
  await w.pass(500, () => { expect(w.tab.now.get().valuesShown).toBe(false); expect(w.tab.now.get().page?.bytes).toBeUndefined(); });
});
it('a word on the old line, when the page slept and no clock has run yet, opens a new line', async () => {
  const { w } = on;
  const id = await saved(w);
  const { lines } = w;
  vi.setSystemTime(Date.now() + 40000);
  w.say(w.shop, { t: 'bytes', file: 'CVBCLIEN.DBF', at: 1, hex: '41' }, 0);
  hangs(w);
  await w.does(() => { vi.advanceTimersByTime(1); });
  expect(w.says(id).key).toBe('saved_at');
  await w.pass(2000);
  expect(w.lines).toBeGreaterThan(lines);
});

it.each([['older', 'nothing was lost'], ['the same', 'nothing was lost'], ['older', 'the line is new']] as const)('a picture with %s numbers leaves the time of a proof alone: %s', async (kind, line) => {
  const { w } = on;
  const id = await saved(w);
  w.plan.push({ name: 'read_job', status: 503, always: true });
  await w.breaks();
  expect(w.says(id).key).toBe('saved_at');
  if (kind === 'older') { w.shop.eventNo -= 3; w.shop.head -= 1; }
  if (line === 'nothing was lost') { await w.pass(1500); await w.does(() => w.say(w.shop, picture(w))); }
  expect(await keys(w, id, 15000)).toEqual(['saved_at']);
  expect(w.tab.phone.job?.receipt).toBeDefined();
});
it('a quiet page on a good line asks for nothing', async () => {
  const { w } = on;
  await saved(w);
  await w.pass(3000);
  const from = w.log.length;
  await w.pass(60000, undefined, 250);
  expect([calls(w, 'read_job', from), calls(w, 'door', from)]).toEqual([0, 0]);
});

it('a line that ended is over once: the next try to open one makes no answer late', async () => {
  const { w } = on;
  const id = await saved(w);
  w.plan.push({ name: 'door', status: 503, ms: 50, always: true });
  await w.breaks();
  await w.pass(3000);
  w.latency = () => 800;
  const from = w.log.length;
  await w.does(() => { void w.tab.line.read(id).catch(() => undefined); });
  await w.pass(200);
  await w.does(() => w.tab.phone.again());
  await w.pass(3000);
  expect(w.says(id).key).toBe('saved_at');
  expect(calls(w, 'read_job', from)).toBe(1);
});
