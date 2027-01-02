// What the shop had and then does not have any more, and a browser that has no room at the start. docs/plan/CONTRACT.md, rule 18.
import { expect, it } from 'vitest';
import { again, begin, calls, each, keys, saved } from './ours';
import type { Wild } from './world';

const on = each(false);

it.each(['waiting', 'saved'])('the page heard of it only as %s, and the shop forgot it: it asks "type it twice" before it goes again, and "It is there" sends nothing', async (state) => {
  const { w } = on;
  await begin(w);
  const id = (await w.save('ANN ONE'))!;
  await w.pass(1000);
  if (state === 'saved') await w.run(id);
  w.shop.jobs.delete(id);
  await w.breaks();
  await w.pass(3000);
  // From the list, as from the window of the last ones, the same entry is opened.
  await w.does(() => w.tab.phone.another());
  await w.does(() => w.tab.phone.show(id));
  expect(w.says(id).key).toBe('unsure');
  const from = w.log.length;
  await w.does(() => w.tab.phone.note('missing'));
  await w.does(() => w.tab.phone.tryAgain());
  await w.pass(5000);
  expect([w.tab.phone.twice, calls(w, 'add_job', from)]).toEqual([true, 0]);
  await w.does(() => w.tab.phone.note('there'));
  await w.pass(5000);
  expect([w.tab.phone.twice, calls(w, 'add_job', from)]).toEqual([false, 0]);
  await again(w);
  await w.pass(2000);
  expect([calls(w, 'add_job', from), [...w.shop.jobs.keys()]]).toEqual([1, [id]]);
});

it('nobody could tell, and only the tap on "Try again" finds out that the shop forgot it: the page asks first here too', async () => {
  const { w } = on;
  await begin(w);
  const id = (await w.save('ANN ONE'))!;
  await w.pass(1000);
  await w.run(id, 'unsure');
  w.shop.jobs.delete(id);
  await again(w);
  await w.pass(2000);
  expect(w.job(id)).toMatchObject({ state: 'waiting', v: 1 });
  expect(w.shop.jobs.size).toBe(1);
});

it.each([false, true])('the shop forgot an entry: a yes sends it again with the same number, and its first version counts (after a reload: %s)', async (reload) => {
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
  await again(w);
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
  await again(w);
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

it('the shop forgot an undo, and two quick taps on the same yes send one', async () => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  let preview: Wild;
  await w.does(() => { void w.tab.phone.previewUndo(id).then((x) => { preview = x; }); });
  await w.pass(2500);
  await w.does(() => { void w.tab.phone.undo(preview); });
  await w.pass(1000);
  const undos = () => [...w.shop.jobs.values()].filter((j) => j.kind === 'undo');
  w.shop.jobs.delete(undos()[0]!.id);
  await w.breaks();
  await w.pass(3000);
  await w.does(() => { for (let i = 0; i < 2; i++) void w.tab.phone.undo(preview); });
  await w.pass(3000);
  expect(undos()).toHaveLength(1);
  await w.run(undos()[0]!.id);
  await w.pass(2000);
  expect([w.says(id).key, w.job(id)!.state]).toEqual(['undone', 'undone']);
});

it.each(['saved', 'waiting'])('the shop forgot an entry that was %s, the page is loaded again, and the answer to the yes is lost on the way: one entry, and its versions begin at 1', async (state) => {
  const { w } = on;
  await begin(w);
  const id = (await w.save('ANN ONE'))!;
  await w.pass(1000);
  if (state === 'saved') await w.run(id);
  w.shop.jobs.delete(id);
  await w.breaks();
  await w.pass(4000);
  await w.reload();
  await w.pass(3000);
  await w.does(() => w.tab.phone.show(id));
  await w.pass(5000);
  expect([w.shop.jobs.size, w.says(id).key]).toEqual([0, 'unsure']);
  await again(w, () => w.plan.push({ name: 'add_job', lost: true }));
  await w.pass(40000, undefined, 250);
  expect([w.shop.jobs.size, w.job(id)?.v]).toEqual([1, 1]);
  await w.run(id);
  await w.pass(1500);
  expect(w.says(id).key).toBe('saved');
});

it('a yes, and a reload before the entry went: it goes, once', async () => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.shop.jobs.delete(id);
  await w.breaks();
  await w.pass(4000);
  await again(w, () => w.plan.push({ name: 'read_job', ms: 5000 }));
  await w.reload();
  await w.pass(8000, undefined, 250);
  expect(w.shop.jobs.size).toBe(1);
  await w.run(id);
  await w.pass(1500);
  expect(w.says(id).key).toBe('saved');
});

it('nobody looks at a forgotten entry and the line is quiet: the shop is not asked about it, so its database can sleep, and a tap asks at once', async () => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.shop.jobs.delete(id);
  await w.breaks();
  await w.pass(5000);
  expect(w.says(id).key).toBe('unsure');
  await w.does(() => w.tab.phone.another());
  let from = w.log.length;
  await w.pass(300000, undefined, 500);
  expect([calls(w, 'read_job', from), calls(w, 'add_job', from)]).toEqual([0, 0]);
  from = w.log.length;
  await w.does(() => w.tab.phone.show(id));
  await again(w);
  await w.pass(2000);
  expect(calls(w, 'read_job', from)).toBeGreaterThan(0);
  expect(w.says(id).key).toBe('waiting');
});

it.each([false, true])('a forgotten entry is in the list: each new picture that does not name it is a reason for one question, also when the first answer is lost, and it never goes by itself (after a reload: %s)', async (reload) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.shop.jobs.delete(id);
  await w.breaks();
  await w.pass(5000);
  if (reload) { await w.reload(); await w.pass(5000); }
  await w.does(() => w.tab.phone.another());
  await w.does(() => w.tab.phone.showAll());
  const from = w.log.length;
  for (let n = 1; n <= 3; n++) {
    await w.breaks();
    await w.pass(60000, undefined, 500);
    expect(calls(w, 'read_job', from), `after picture ${n}`).toBe(n);
  }
  w.plan.push({ name: 'read_job', net: true });
  await w.breaks();
  await w.pass(60000, undefined, 500);
  expect([calls(w, 'read_job', from), calls(w, 'add_job', from), w.says(id).key]).toEqual([5, 0, 'unsure']);
});

it.each([['a question', 'read_job'], ['its sending', 'add_job']])('the answer to %s from before the shop forgot the entry comes after a person sent it again: it says nothing about the new one', async (_, name) => {
  const { w } = on;
  await begin(w);
  const typing = (data: Wild) => ({ ...data, state: 'typing', stateVersion: 2, queuePosition: undefined });
  // The shop is at version 2 when it answers this one, and the answer takes half a minute.
  const late = () => { w.plan.push({ name, ms: 32000 }); let once = true; w.answer = (called, a) => { if (called !== name || !a.data || !once) return a; once = false; return { ...a, data: typing(a.data) }; }; };
  if (name === 'add_job') late();
  const id = (await w.save('ANN ONE'))!;
  await w.pass(300);
  await w.does(() => w.step(w.shop, w.job(id)!));
  if (name === 'read_job') { late(); await w.does(() => { void w.tab.line.read(id).catch(() => undefined); }); await w.pass(300); }
  w.shop.jobs.delete(id);
  await w.breaks();
  await w.pass(28000, undefined, 250);
  expect(w.says(id).key).toBe('unsure');
  await again(w);
  await w.pass(1000);
  expect(w.job(id)).toMatchObject({ state: 'waiting', v: 1 });
  const from = w.log.length;
  expect(await keys(w, id, 5000)).toEqual(['waiting']);
  expect(w.log.slice(from).some((l) => (l.t === 'answer' ? l.job : l.t === 'msg' ? l.e : {}).stateVersion === 2), 'the old one came').toBe(true);
  expect(w.tab.now.get().page?.book.get(id)?.version).toBe(1);
  await w.run(id);
  await w.pass(1000);
  expect(w.says(id).key).toBe('saved');
});

it.each([401, 403, 410, 'other rights'])('a question is on its way, the entry goes again, and the answer to that question is %s: that counts all the same', async (what) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.plan.push({ name: 'read_job', ms: 3000, ...(typeof what === 'number' && { status: what }) });
  await w.does(() => { void w.tab.line.read(id).catch(() => undefined); });
  if (what === 'other rights') w.shop.rights++;
  await w.does(() => { void w.tab.line.ask(id).catch(() => undefined); });
  const rights = w.tab.now.get().page!.rights;
  let hidden = false;
  await w.pass(3500, () => { hidden ||= !w.tab.now.get().valuesShown; }, 50);
  expect(hidden).toBe(true);
  if (what === 'other rights') expect(w.tab.now.get().page!.rights).toBe(rights + 1);
  else if (what !== 403) expect(w.tab.now.get().link).toBe('ended');
});

it.each([401, 403, 410, 'other rights'])('the answer to a question from before the shop forgot the entry comes after the yes, and it is %s: that counts, and the entry keeps its new state', async (what) => {
  const { w } = on;
  await begin(w);
  const id = await saved(w);
  w.plan.push({ name: 'read_job', ms: 40000, ...(typeof what === 'number' && { status: what }) });
  // Only this answer names the other rights yet. The shop follows a moment later.
  if (what === 'other rights') w.answer = (name, a) => { const job = a.data as Wild; return name === 'read_job' && job?.id === id && job.state === 'saved' ? { ...a, data: { ...job, rightsVersion: 2 } } : a; };
  await w.does(() => { void w.tab.line.read(id).catch(() => undefined); });
  await w.pass(1000);
  w.shop.jobs.delete(id);
  await w.pass(30000, undefined, 250);
  expect(w.says(id).key).toBe('unsure');
  await again(w);
  await w.pass(2000);
  expect([w.says(id).key, w.job(id)?.v]).toEqual(['waiting', 1]);
  if (what === 'other rights') { await w.pass(3000); w.shop.rights = 2; }
  const { lines } = w;
  let hidden = false;
  const seen = new Set<string>();
  await w.pass(12000, () => { seen.add(w.says(id).key); hidden ||= !w.tab.now.get().valuesShown; }, 50);
  if (what === 401 || what === 410) return expect(w.tab.now.get().link).toBe('ended');
  expect(hidden).toBe(true);
  expect(w.lines).toBeGreaterThan(lines);
  expect([seen.has('saved'), seen.has('unsure')]).toEqual([false, false]);
});

it.each([['its first sending', 'add_job'], ['a question', 'read_job']])('the shop forgot an entry before the page ever heard of it, and it goes again by itself: the answer to %s from before that says "saved", and that is nothing about the new one', async (_, name) => {
  const { w } = on;
  await begin(w);
  // The line names nothing, the sending gets no answer, and what the shop says of the saved entry takes a minute.
  w.tab.socket!.mute = true;
  if (name === 'read_job') w.plan.push({ name: 'add_job', lost: true });
  w.plan.push({ name, ms: 60000 });
  let once = true;
  w.answer = (called, a) => {
    if (called !== name || !a.data || !once) return a;
    once = false;
    const j = w.job((a.data as Wild).id)!;
    for (let i = 0; i < 3; i++) w.step(w.shop, j, undefined, true);
    return { ...a, data: { ...(a.data as Wild), state: j.state, stateVersion: j.v, queuePosition: undefined, receipt: j.receipt, rightsVersion: 2 } };
  };
  const id = (await w.save('ANN ONE'))!;
  for (let i = 0; i < 60 && once; i++) await w.pass(250);
  expect(once, 'the shop gave the answer that comes late').toBe(false);
  w.shop.jobs.delete(id);
  const from = w.log.length;
  for (let i = 0; i < 200 && !w.job(id); i++) await w.pass(250);
  expect(w.log.slice(from).some((l) => l.t === 'none'), 'the shop said that it has no such number').toBe(true);
  await w.pass(1000);
  expect([calls(w, 'add_job'), w.says(id).key, w.job(id)?.v]).toEqual([name === 'add_job' ? 1 : 2, 'waiting', 1]);
  const old = () => w.log.slice(from).some((l) => (l.t === 'answer' ? l.job : l.t === 'msg' ? l.e : {}).stateVersion === 4);
  expect(old(), 'not there yet').toBe(false);
  expect(w.tab.now.get().page!.rights).toBe(1);
  // What this person may see is true all the same.
  w.shop.rights = 2;
  expect(await keys(w, id, 50000)).toEqual(['waiting']);
  expect([old(), w.tab.now.get().page!.rights, w.tab.now.get().page!.book.get(id)?.version]).toEqual([true, 2, 1]);
  await w.run(id);
  await w.pass(1000);
  expect(w.says(id).key).toBe('saved');
});
