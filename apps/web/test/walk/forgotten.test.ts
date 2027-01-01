// What the shop had and then does not have any more, and a browser that has no room at the start. docs/plan/CONTRACT.md, rule 18.
import { expect, it } from 'vitest';
import { begin, calls, each, saved } from './ours';
import type { Wild } from './world';

const on = each(false);

it.each([false, true])('the shop forgot an entry: one tap on "Try again" sends it again with the same number, and its first version counts (after a reload: %s)', async (reload) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  const { shop } = w;
  shop.jobs.delete(id);
  await w.does(() => { void w.tab.line.read(id).catch(() => undefined); });
  await w.pass(1000);
  if (reload) { await w.reload(); await w.pass(2000); await w.does(() => w.tab.phone.show(id)); await w.pass(1000); }
  expect(w.says(id).key).toBe('unsure');
  const from = w.log.length;
  await w.pass(40000);
  expect(calls(w, 'add_job', from), 'it never goes by itself').toBe(0);
  // The person looked at the old screen first.
  await w.does(() => w.tab.phone.note('missing'));
  await w.does(() => w.tab.phone.tryAgain());
  await w.pass(3000);
  expect(calls(w, 'add_job', from)).toBe(1);
  expect(shop.jobs.get(id)).toMatchObject({ state: 'waiting', v: 1 });
  expect(w.says(id).key).toBe('waiting');
  await w.run(id);
  await w.pass(2000);
  expect(w.says(id).key).toBe('saved');
  expect(shop.jobs.size).toBe(1);
});

it('it was typed again, and nobody can tell once more: the person is asked to look again, because the first look was before that', async () => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.shop.jobs.delete(id);
  await w.does(() => { void w.tab.line.read(id).catch(() => undefined); });
  await w.pass(1000);
  await w.does(() => w.tab.phone.note('missing'));
  await w.does(() => w.tab.phone.tryAgain());
  await w.pass(3000);
  await w.run(id, 'unsure');
  await w.pass(1000);
  expect(w.says(id).key).toBe('unsure');
  expect(w.tab.phone.entry?.noted).toBeUndefined();
});

it.each([false, true])('the shop forgot an undo: the same yes sends it again with the same number, and a new preview is a new request (preview over: %s)', async (over) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  const { shop } = w;
  let preview: Wild;
  await w.does(() => { void w.tab.phone.previewUndo(id).then((x) => { preview = x; }); });
  await w.pass(2500);
  const yes = async () => { await w.does(() => { void w.tab.phone.undo(preview); }); await w.pass(1500); };
  await yes();
  const first = [...shop.jobs.values()].find((j) => j.kind === 'undo')!;
  expect(first.state).toBe('waiting');
  shop.jobs.delete(first.id);
  await w.does(() => { void w.tab.line.read(first.id).catch(() => undefined); });
  await w.pass(1000);
  if (over) { await w.does(() => { void w.tab.phone.previewUndo(id).then((x) => { preview = x; }); }); await w.pass(2500); }
  await yes();
  const undos = [...shop.jobs.values()].filter((j) => j.kind === 'undo');
  expect(undos).toHaveLength(1);
  expect(undos[0]!.id === first.id).toBe(!over);
  await w.run(undos[0]!.id);
  await w.pass(2000);
  expect(w.says(id).key).toBe('undone');
});

it.each([false, true])('a forgotten undo is opened from the list: "Try again" sends the same one, or shows the entry again when its preview is over (%s)', async (over) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  const { shop } = w;
  let preview: Wild;
  await w.does(() => { void w.tab.phone.previewUndo(id).then((x) => { preview = x; }); });
  await w.pass(2500);
  await w.does(() => { void w.tab.phone.undo(preview); });
  await w.pass(1500);
  const first = [...shop.jobs.values()].find((j) => j.kind === 'undo')!;
  shop.jobs.delete(first.id);
  await w.does(() => { void w.tab.line.read(first.id).catch(() => undefined); });
  await w.pass(1000);
  const from = w.log.length;
  await w.does(() => w.tab.phone.show(first.id));
  await w.pass(2000);
  expect([calls(w, 'request_undo', from), w.says(first.id).key], 'opening it is no yes').toEqual([0, 'unsure']);
  if (over) w.plan.push({ name: 'request_undo', status: 409, details: 'no_preview', code: 'PT409' });
  await w.does(() => w.tab.phone.note('missing'));
  await w.does(() => w.tab.phone.tryAgain());
  await w.pass(2000);
  expect(calls(w, 'request_undo', from)).toBe(1);
  expect(w.tab.phone.trouble).toBeUndefined();
  if (over) return expect([w.tab.phone.entry?.id, w.says(id).key, shop.jobs.size]).toEqual([id, 'saved', 1]);
  expect(shop.jobs.get(first.id)).toMatchObject({ kind: 'undo', v: 1 });
  await w.run(first.id);
  await w.does(() => w.tab.phone.show(id));
  await w.pass(2000);
  expect(w.says(id).key).toBe('undone');
});

it('a forgotten entry is opened from the list: that is no yes, so it does not go again', async () => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.shop.jobs.delete(id);
  await w.does(() => { void w.tab.line.read(id).catch(() => undefined); });
  await w.pass(1000);
  await w.does(() => w.tab.phone.another());
  const from = w.log.length;
  await w.does(() => w.tab.phone.show(id));
  await w.pass(40000);
  expect([calls(w, 'add_job', from), w.says(id).key]).toEqual([0, 'unsure']);
});

it('the browser has no room for the shop: "Try again" begins again, and then the page has a shop and a way out for its entries', async () => {
  const { w } = on;
  w.open(); w.disk.full = true; await w.quiet(); await w.pass(1000);
  expect(w.tab.now.get().link).toBe('lost');
  w.disk.full = false;
  await w.does(() => w.tab.phone.again());
  await w.pass(3000);
  expect(w.tab.now.get()).toMatchObject({ link: 'open', shopId: [...w.shops.keys()][0] });
  await saved(w);
  expect(w.shops.size).toBe(1);
});
