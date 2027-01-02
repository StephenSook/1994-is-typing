// What the aimed tests of this folder begin with: a page on a shop that is well, and its words over time.
import { afterEach, beforeEach, expect } from 'vitest';
import { unuse, use, world, type Wild } from './world';

export type World = ReturnType<typeof world>;
/** A new page for each test. `begins` = false: the test opens it itself. */
export function each(begins = true) {
  const on = {} as { w: World };
  beforeEach(async () => { use(); on.w = world(); if (begins) await begin(on.w); });
  afterEach(() => { on.w.close(); unuse(); });
  return on;
}
export async function begin(w: World) { w.open(); await w.quiet(); await w.pass(2000); }
export async function saved(w: World, name = 'ANN ONE') {
  const id = (await w.save(name))!;
  await w.pass(1000); await w.run(id);
  expect(w.says(id).key).toBe('saved');
  return id;
}
/** Every word that stands there in this time, in its order. */
export async function keys(w: World, id: string, ms: number) {
  const out: string[] = [w.says(id).key];
  await w.pass(ms, () => { const { key } = w.says(id); if (out.at(-1) !== key) out.push(key); });
  return out;
}
/** How often this was asked since `from`, a length of the log. */
export const calls = (w: World, name: string, from = 0) => w.log.slice(from).filter((l) => l.t === 'call' && l.name === name).length;
export const picture = (w: World, more: object = {}) => ({ t: 'snapshot', headRev: w.shop.head, eventNo: w.shop.eventNo, rightsVersion: w.shop.rights, power: 'on', paused: false, jobs: [], ...more });
/** Finds the record of the shop, opens it and writes another name in it. */
export async function changes(w: World, name = 'ANN B') {
  let found: Wild;
  await w.does(() => { void w.tab.phone.find('SAMPLE').then((x) => { found = x; }); });
  await w.pass(500);
  expect(found.rows).toHaveLength(1);
  await w.does(() => w.tab.phone.open(found.rows[0], found));
  await w.write(name);
}
/** The person looked at the old screen and wants it once more. Then the page asks if it may be typed twice, and only the yes to that sends it. */
export async function again(w: World, before: () => unknown = () => undefined) {
  const from = w.log.length;
  await w.does(() => w.tab.phone.note('missing'));
  await w.does(() => w.tab.phone.tryAgain());
  await w.pass(1000);
  expect([w.tab.phone.twice, calls(w, 'add_job', from)], 'the page asks first').toEqual([true, 0]);
  before();
  await w.does(() => w.tab.phone.sendTwice());
}
/** An entry goes out, and the page hears nothing of it: the line is silent, and what the shop says of it to `name` takes a minute. By then it was in this state, and the shop forgot it. */
export async function slowWord(w: World, name: string, state: 'waiting' | 'saved' | 'undone', more: object = {}, kept: (j: Wild) => void = () => undefined) {
  w.tab.socket!.mute = true;
  if (name === 'read_job') w.plan.push({ name: 'add_job', lost: true });
  w.plan.push({ name, ms: 60000 });
  let once = true;
  w.answer = (called, a) => {
    if (called !== name || !a.data || !once) return a;
    once = false;
    const j = w.job((a.data as Wild).id)!;
    if (state !== 'waiting') for (let i = 0; i < 3; i++) w.step(w.shop, j, undefined, true);
    if (state === 'undone') w.move(w.shop, j, 'undone', {}, true);
    return { ...a, data: { ...(a.data as Wild), state: j.state, stateVersion: j.v, queuePosition: state === 'waiting' ? 0 : undefined, receipt: j.receipt, ...more } };
  };
  const id = (await w.save('ANN ONE'))!;
  for (let i = 0; i < 60 && once; i++) await w.pass(250);
  expect(once, 'the shop gave the answer that comes late').toBe(false);
  kept(w.job(id));
  w.shop.jobs.delete(id);
  return id;
}
