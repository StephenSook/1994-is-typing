// Orders of events that are rare, one for each thing that the walks and the stories do not look at by themselves.
import { UndoPreview } from '@1994/contract';
import { expect, it } from 'vitest';
import { deskWord } from '../desk-word';
import { noteOf } from './note';
import { calls, changes, each, keys, picture, saved } from './ours';
import { words, type Wild } from './world';

const on = each();
/** All that this browser keeps, in both stores. */
async function disk() {
  const all = [JSON.stringify([...on.w.kept])];
  for (const { name } of await indexedDB.databases()) await new Promise<void>((done) => {
    const open = indexedDB.open(name!);
    open.onsuccess = () => {
      const db = open.result;
      const names = [...db.objectStoreNames];
      if (!names.length) { db.close(); done(); return; }
      const tx = db.transaction(names);
      for (const one of names) { const got = tx.objectStore(one).getAll(); got.onsuccess = () => { all.push(JSON.stringify(got.result)); }; }
      tx.oncomplete = () => { db.close(); done(); };
    };
  });
  return all.join('\n');
}

it('a record grew too large to be told: its values go from the receipt, also from one that comes later', async () => {
  const { w } = on;
  const id = await saved(w);
  const other = await saved(w, 'ANN TWO');
  await w.does(() => w.tab.phone.show(id));
  const key = w.tab.phone.job!.receipt!.changedRowKey!;
  w.shop.head++;
  await w.does(() => w.say(w.shop, { t: 'record', op: 'too_large', rev: w.shop.head, formId: 'customer', key, rowVersion: 2 }));
  await w.pass(500);
  const receipt = (one: string) => w.tab.now.get().page!.jobs.get(one)!.receipt;
  expect([receipt(id), !!receipt(other)]).toEqual([undefined, true]);
  expect(w.says(id)).toMatchObject({ key: 'saved', more: 'Its details can no longer be shown here.' });
  await w.does(() => { void w.tab.line.read(id); });
  await w.pass(500);
  expect([w.says(id).key, receipt(id)]).toEqual(['saved', undefined]);
});

it('a copy that was put back says so, and never Saved: on the phone, at the desk, and without a network', async () => {
  const { w } = on;
  const job = { id: crypto.randomUUID(), kind: 'restore' as const, state: 'checking' as const, v: 2, values: {} };
  w.shop.jobs.set(job.id, job);
  await w.does(() => w.step(w.shop, job)); await w.pass(500);
  await w.does(() => { w.tab.now.see('review', [job.id]); }); await w.pass(1000);
  const both = () => [w.says(job.id).title, deskWord(w.tab.now.get(), job.id, words)];
  expect(w.says(job.id)).toMatchObject({ key: 'saved', title: 'Copy restored.' });
  expect(both()).toEqual(['Copy restored.', 'Copy restored.']);
  for (const phone of [{ mode: 'practice' as const }, { mode: 'practice' as const, stored: new Set([job.id]) }]) expect(words.status(w.tab.now.get().page!, job.id, phone).title).toBe('Copy restored.');
  await w.online(false);
  expect(w.says(job.id)).toMatchObject({ key: 'saved_at', title: 'Copy restored.' });
  // The time stands beside it, because nobody knows what is so now.
  expect(w.says(job.id).more).toMatch(/2026|2027/);
  expect(both()).toEqual(['Copy restored.', 'Copy restored.']);
});

it.each(['saved', 'waiting'])('the shop had the entry (%s) and knows it no more: a person decides, and nothing goes out by itself', async (state) => {
  const { w } = on;
  const id = state === 'saved' ? await saved(w) : (await w.save('ANN ONE'))!;
  await w.pass(1000);
  const from = w.log.length;
  w.shop.jobs.delete(id);
  await w.breaks();
  expect((await keys(w, id, 60000)).at(-1)).toBe('unsure');
  await w.reload();
  expect((await keys(w, id, 40000)).at(-1)).toBe('unsure');
  expect(calls(w, 'add_job', from)).toBe(0);
});
it('the page is loaded again after an entry went out and its answer was lost: one job', async () => {
  const { w } = on;
  w.plan.push({ name: 'add_job', lost: true, ms: 9000 });
  const id = (await w.save('ANN ONE'))!;
  await w.pass(1000); await w.reload(); await w.pass(30000, undefined, 250);
  expect([...w.shop.jobs.keys()]).toEqual([id]);
});
it.each([false, true])('the shop answers with the number of another phone, and ours is nowhere: %s', async (none) => {
  const { w } = on;
  const [real, other] = [w.shop, crypto.randomUUID()];
  w.answer = (name, a: Wild) => { if (name !== 'add_job') return a; if (none) real.jobs.delete(a.data.id); return { ...a, data: { ...a.data, id: other, draftId: crypto.randomUUID() } }; };
  const id = (await w.save('ANN ONE'))!;
  expect(await keys(w, id, 60000)).not.toContain('saved');
  expect(real.jobs.size).toBe(none ? 0 : 1);
});
it('the next shop begins with the same number as the last one, and its first picture counts', async () => {
  const { w } = on;
  w.shop.over = 410;
  await w.breaks(); await w.pass(1000);
  expect(w.tab.now.get().link).toBe('ended');
  await w.does(() => w.tab.phone.again()); await w.pass(3000);
  await w.pass(15000, () => { expect([w.tab.now.get().link, w.tab.now.get().valuesShown]).toEqual(['open', true]); });
});

it.each([['waiting', 410], ['checking', 410], ['saved', 410], ['undone', 410], ['waiting', 401], ['saved', 401]] as const)('the shop ends, and the entry was %s without a proof: nobody can tell (%i)', async (state, status) => {
  const { w } = on;
  const id = (await w.save('ANN ONE'))!;
  await w.pass(1000);
  w.plan.push({ name: 'read_job', status: 503, always: true });
  const job = w.job(id)!;
  for (let i = 0; i < 5 && job.state !== state; i++) { await w.does(() => (job.state === 'saved' ? w.move(w.shop, job, 'undone') : w.step(w.shop, job))); await w.pass(300); }
  expect(job.state).toBe(state);
  w.shop.over = status as 401 | 410;
  await w.breaks(); await w.pass(5000);
  expect([w.tab.now.get().link, w.says(id).key]).toEqual(['ended', 'unknown']);
});
it.each([401, 410])('the shop ends with %i while a record of it is open: nothing of the record stays, in memory or on the disk', async (status) => {
  const { w } = on;
  await saved(w);
  await changes(w);
  expect(JSON.stringify(w.tab.phone.draft)).toContain('1 WAY');
  w.shop.over = status as 401 | 410;
  await w.breaks(); await w.pass(2000);
  const all = JSON.stringify(w.tab.phone.draft) + await noteOf(w) + JSON.stringify([...w.tab.now.get().page?.jobs.values() ?? []]);
  const store = await disk();
  expect([all, store].map((text) => ['1 WAY', 'rowsBefore'].filter((value) => text.includes(value)))).toEqual([[], []]);
  // And the disk was read at all.
  expect(store).toContain('ANN ONE');
});

it.each(['no_screen', 'everything'] as const)('the door says what this person may see (%s), and until the next answer the receipt is not there', async (sees) => {
  const { w } = on;
  if (sees === 'everything') { w.sees = 'no_screen'; await w.breaks(); await w.pass(3000); }
  const id = await saved(w);
  w.sees = sees;
  w.plan.push({ name: 'read_job', ms: 3000 });
  const { doors } = { ...w.seen };
  await w.breaks();
  let first: unknown;
  await w.pass(4000, () => { const { page } = w.tab.now.get(); if (w.seen.doors > doors && page?.sees === sees) first ??= { receipt: page.jobs.get(id)?.receipt }; }, 50);
  expect(first).toEqual({ receipt: undefined });
});
it.each(['answer', 'disk'])('the rights came from the %s, and then the line is behind: no lower picture counts, and it is not asked without end', async (from) => {
  const { w } = on;
  const id = await saved(w);
  w.shop.rights = 5;
  if (from === 'disk') { await w.breaks(); await w.pass(3000); }
  w.plan.push({ name: 'door', status: 503, always: true });
  await w.reload();
  await w.does(() => w.tab.phone.show(id));
  await w.pass(9000);
  expect(w.tab.now.get().page?.rights).toBe(5);
  w.plan.length = 0;
  w.shop.rights = 4;
  w.plan.push({ name: 'read_job', lost: true, ms: 50, always: true });
  const { lines } = w;
  await w.pass(60000, () => { expect(w.tab.now.get().page?.rights).toBe(5); expect(w.says(id).key).not.toBe('saved'); }, 250);
  expect(w.lines - lines).toBeLessThan(20);
});
it('a reason that was written for lower rights is not shown', async () => {
  const { w } = on;
  const id = (await w.save('ANN ONE'))!;
  await w.pass(1000); await w.run(id, 'refused'); await w.pass(1000);
  const job = w.job(id)!;
  const { reason } = job;
  job.reason = 'NAME OF SOMEBODY';
  w.plan.push({ name: 'read_job', ms: 2000 });
  await w.does(() => { void w.tab.line.ask(id).catch(() => undefined); });
  await w.pass(200);
  job.reason = reason;
  w.shop.rights++;
  await w.does(() => w.say(w.shop, picture(w)));
  await w.pass(5000, () => { expect(w.tab.now.get().page?.jobs.get(id)?.reason).not.toBe('NAME OF SOMEBODY'); });
});
it('a preview names one record, not none and not two', () => {
  const gone = { file: 'CVBCLIEN.DBF', rowNumber: 23, key: '23', before: { code: '23' }, after: null, beforeBytes: null, afterBytes: null };
  const reads = (all: unknown[]) => UndoPreview.safeParse({ previewId: crypto.randomUUID(), targetJobId: crypto.randomUUID(), expectedHead: 3, laterJobs: 0, endsAt: '2099-01-01T00:00:00Z', gone: all }).success;
  expect([[gone], [], [gone, gone]].map(reads)).toEqual([true, false, false]);
});
