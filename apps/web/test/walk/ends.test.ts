// Random orders in which shops end, people leave notes and browsers run full. The judge looks only at the store, the databases, the server and what the page
// says. SEED and ORDERS run others: what is found names its order.
import { act } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { unuse, use, world, type Wild } from './world';

beforeEach(use);
afterEach(unuse);
const from = Number(process.env.SEED ?? 1), many = Number(process.env.ORDERS ?? 30);
/** Orders that once lost an entry. 40384: another customer was typed over words that came back into the form. */
const FOUND = process.env.SEED ? [] : [40384];
const dice = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; let x = s; x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d) >>> 0; x ^= x >>> 12; return (x >>> 0) / 4294967296; };
const dbRows = async (name: string) => new Promise<string>((done, fail) => { const ask = indexedDB.open(name); ask.onerror = () => fail(ask.error); ask.onsuccess = () => { const db = ask.result; const names = [...db.objectStoreNames]; if (!names.length) { db.close(); return done('[]'); } const tx = db.transaction(names); const all = names.flatMap((s) => [tx.objectStore(s).getAll(), tx.objectStore(s).getAllKeys()]); tx.oncomplete = () => { db.close(); done(JSON.stringify(all.map((x) => x.result))); }; }; });
it.each([...Array.from({ length: many }, (_, i) => from + i), ...FOUND])('order %i', async (seed) => {
  const r = dice(seed * 7919); for (let i = 0; i < 5; i++) r();
  const w = world(); const steps: string[] = []; const bad = new Map<string, string>();
  const note = (k: string) => { if (!bad.has(k)) bad.set(k, steps.slice(-9).join(' | ')); };
  const list = (): Wild[] => JSON.parse(w.kept.get('1994:mine') ?? '[]');
  const thrown = new Map<string, string>(); const taps = new Set<string>(); const names = new Map<string, string>(); let last: Wild[] = []; const gone = new Set<string>();
  // What the phone knew of each entry right before it wrote its list. One can be proven and leave with its shop between two looks of the judge.
  const written = new Map<string, Wild>();
  const put = w.kept.set.bind(w.kept);
  w.kept.set = (key, value) => { if (key === '1994:mine') for (const e of w.tab?.session.mine() ?? []) written.set(e.id, e); return put(key, value); };
  const serverOf = (e: Wild) => w.shops.get(e.shopId)?.jobs.get(e.id);
  const judge = () => {
    const now = list(); const has = new Set(now.map((e) => e.id));
    for (const old of last) if (!has.has(old.id) && !gone.has(old.id)) {
      const then = written.get(old.id);
      const e = { ...old, noted: old.noted ?? then?.noted, heard: (then?.heard?.version ?? 0) > (old.heard?.version ?? 0) ? then?.heard : old.heard };
      gone.add(e.id);
      if (taps.has(e.id)) continue;
      const s = serverOf(e)?.state;
      // Another entry took its place. Then that one holds the same words.
      const heirs = [...now, ...last].filter((m) => m.id !== e.id && (m.kin ?? m.id) === (e.kin ?? e.id));
      if (heirs.length) { if (!heirs.some((m) => JSON.stringify(Object.entries(m.send).sort()) === JSON.stringify(Object.entries(e.send).sort()))) note('WORDS GONE WITH THE OLD ENTRY'); continue; }
      // Somebody saw it there. That it is not there is no end: its words are still wanted.
      if (e.noted === 'there') continue;
      if (s === 'saved' || s === 'undone') { if (!['saved', 'undone'].includes(e.heard?.state)) note(`LEFT, server ${s}, but the page knew ${JSON.stringify(e.heard)}`); continue; }
      note(`LOST server ${s} entry ${JSON.stringify({ ...e, values: 0, send: 0 })}`);
    }
    last = now;
    const at = new Map<string, number>(); for (const shop of w.shops.values()) for (const id of shop.jobs.keys()) at.set(id, (at.get(id) ?? 0) + 1);
    for (const [id, n] of at) if (n > 1) note(`ONE NUMBER IN ${n} SHOPS ${id}`);
    for (const e of now) { const k = w.says(e.id).key; if (w.tab.now.get().mine.some((m: Wild) => m.id === e.id) && ['saved', 'saved_at'].includes(k) && !['saved', 'undone'].includes(serverOf(e)?.state as string)) note(`SAYS ${k}, server ${serverOf(e)?.state}`); }
    // The person said yes to a second one, or it is not there twice.
    const may = new Map<string, number>(); for (const shop of w.shops.values()) for (const j of shop.jobs.values()) if (!['refused', 'conflict', 'undone'].includes(j.state)) may.set(`${j.values.name}`, (may.get(`${j.values.name}`) ?? 0) + 1);
    for (const [name, n] of may) if (n > 1 + (yes.get(name) ?? 0)) note(`TWICE WITHOUT THE QUESTION ${n} yeses ${yes.get(name) ?? 0}`);
  };
  const yes = new Map<string, number>();
  const pass = (ms: number) => w.pass(ms, judge, 250);
  const pick = () => { const all = w.tab.session.mine().filter((e) => !e.sample); return all[Math.floor(r() * all.length)]; };
  let count = 0;
  const save = async () => { if (w.tab.session.mine().length > 14) return; const name = `Q${seed}X${count++}Z`; const id = await w.save(name); if (id) { names.set(id, name.toUpperCase()); } };
  const ends = async (how: number) => {
    const shop = w.shop; if (!shop) return;
    shop.over = r() < 0.8 ? 410 : 401;
    if (how < 0.4) { await w.breaks(); await pass(1500); }
    else { const k = JSON.parse(w.kept.get('1994:shop') ?? 'null'); if (k) w.kept.set('1994:shop', JSON.stringify({ ...k, endsAt: '2020-01-01T00:00:00Z' })); await w.reload(); await pass(500); }
  };
  const acts: [number, string, () => Promise<unknown>][] = [
    [8, 'save', save],
    [2, 'save, no answer', async () => { w.plan.push({ name: 'add_job', lost: true }); await save(); }],
    [2, 'save, adds fail', async () => { w.plan.push({ name: 'add_job', status: 503 }); await save(); }],
    [8, 'step', async () => { const e = pick(); const j = e && w.job(e.id); const s = e && w.shops.get(e.shopId!); if (j && s && !s.over) { await w.does(() => w.step(s, j, r() < 0.2 ? 'refused' : r() < 0.35 ? 'unsure' : undefined)); } }],
    [6, 'run', async () => { const e = pick(); const j = e && w.job(e.id); const s = e && w.shops.get(e.shopId!); if (j && s && !s.over) for (let i = 0; i < 3; i++) await w.does(() => w.step(s, j)); }],
    [2, 'set aside', async () => { const e = pick(); const j = e && w.job(e.id); const s = e && w.shops.get(e.shopId!); if (j && s && !s.over && ['waiting', 'typing'].includes(j.state)) await w.does(() => w.move(s, j, 'set_aside', { reason: 'computer_lost' })); }],
    [2, 'forgets', async () => { const e = pick(); const js = e && w.shops.get(e.shopId!)?.jobs; if (e && js && !['saved', 'undone'].includes(js.get(e.id)?.state as string)) js.delete(e.id); }],
    [4, 'unsure', async () => { const e = pick(); const j = e && w.job(e.id); const s = e && w.shops.get(e.shopId!); if (j && s && !s.over && ['waiting', 'typing', 'checking'].includes(j.state)) { await w.does(() => w.move(s, j, 'unsure', { reason: 'strange_screen' })); await pass(1500); } }],
    [4, 'ends', () => ends(r())],
    [3, 'again', () => w.does(() => w.tab.phone.again())],
    [2, 'joins', async () => { const id = crypto.randomUUID(); w.shops.set(id, { id, jobs: new Map(), head: 1, eventNo: 1, rights: 1, records: new Map(), previews: new Map(), next: 901 }); await w.does(() => w.tab.session.join({ shopId: id, guestCredential: 'x'.repeat(24), endsAt: '2099-01-01T00:00:00Z' })); judge(); await w.reload(); }],
    [3, 'reload', () => w.reload()],
    [2, 'crash', async () => { const run = r(); if (run < 0.5) { w.tab.phone.again(); for (let i = Math.floor(r() * 6); i > 0; i--) await new Promise<void>((d) => { setImmediate(d); }); } await w.reload(); if (r() < 0.5) { await w.reload(); } }],
    [2, 'full', async () => { w.disk.full = true; await pass(r() * 2000); }],
    [3, 'room', async () => { w.disk.full = false; }],
    [2, 'breaks', () => w.breaks()],
    [2, 'offline', async () => { await w.online(false); await pass(r() * 5000); await w.online(true); }],
    [6, 'note', async () => { const e = pick(); if (!e) return; await w.does(() => w.tab.phone.show(e.id)); if (w.says(e.id).key === 'unsure') { await w.does(() => w.tab.phone.note(r() < 0.5 ? 'missing' : 'there')); } }],
    [3, 'throw', async () => { const e = pick(); if (!e) return; await w.does(() => w.tab.phone.show(e.id)); const go = w.tab.phone.throwAway; if (!go) return; taps.add(e.id); await w.does(go); await w.quiet(); if (!w.disk.full && !list().some((x) => x.id === e.id)) { thrown.set(e.id, e.values.name!); } else if (!w.disk.full) note('DELETE DID NOTHING'); }],
    [9, 'new shop', async () => {
      const e = pick(); if (!e) return; await w.does(() => w.tab.phone.show(e.id));
      if (!w.tab.phone.ended || !['unknown', 'dropped', 'set_aside', 'refused', 'conflict', 'unsure'].includes(w.says(e.id).key) || e.of) return;
      if (r() < 0.3) await w.does(() => { w.tab.phone.intoNewShop(); w.tab.phone.intoNewShop(); }); else await w.does(() => w.tab.phone.intoNewShop());
      judge(); if (r() < 0.1) { await w.reload(); return; }
      await pass(r() * 4000); if (w.tab.phone.elsewhere) await w.does(() => w.tab.phone.moveHere());
      if (r() < 0.4) { await act(() => w.tab.phone.save()); if (!w.tab.phone.entry) await act(() => w.tab.phone.save()); await w.quiet(); } else await w.does(() => w.tab.phone.save());
      if (w.tab.phone.doubt) { judge(); if (r() < 0.5) return; yes.set(e.send.name!, (yes.get(e.send.name!) ?? 0) + 1); await act(() => w.tab.phone.saveTwice()); if (w.tab.phone.doubt) await act(() => w.tab.phone.saveTwice()); if (r() < 0.3) { await w.reload(); return; } await w.quiet(); }
      if (r() < 0.25) await w.reload(); await pass(500);
    }],
  ];
  w.open(); await w.quiet(); await w.pass(2000); await save();
  const sum = acts.reduce((a, [n]) => a + n, 0);
  for (let i = 0; i < 26; i++) { let at = r() * sum; const [, name, run] = acts.find(([n]) => (at -= n) < 0)!; steps.push(name); await run(); judge(); await pass(r() * 2500); }
  // Calm: room, a last end and a new shop. What is left of old shops has a Delete, and that is complete.
  steps.push('calm'); w.disk.full = false; w.plan.length = 0; await w.online(true); await w.breaks(); await pass(40000);
  if (w.tab.now.get().link === 'ended') { await w.does(() => w.tab.phone.again()); }
  await pass(40000); steps.push('last end'); await ends(1); await pass(60000); judge();
  const here = w.tab.now.get().shopId;
  const left = w.tab.session.mine().filter((e) => e.shopId !== here && !e.sample);
  if (!here) note('NO NEW SHOP');
  for (const e of left) { await w.does(() => w.tab.phone.show(e.id)); const go = w.tab.phone.throwAway; if (!go) { note(`STAYS FOR EVER ${w.says(e.id).key} ${JSON.stringify({ ...e, values: 0, send: 0 })}`); continue; } taps.add(e.id); thrown.set(e.id, e.values.name!); await w.does(go); await w.quiet(); }
  await w.reload(); await pass(5000);
  const open = new Set(w.tab.session.mine().map((e) => e.values.name?.toUpperCase()));
  const dbs = (await indexedDB.databases()).map((d) => d.name!).filter((n) => [...w.shops.keys()].some((s) => n.endsWith(s)));
  w.close(); await w.quiet();
  const store = [...w.kept.values()].join('\n').toUpperCase(); let rows = ''; for (const d of dbs) rows += await dbRows(d); rows = rows.toUpperCase();
  for (const [id, name] of names) { const nm = name; if (open.has(nm)) continue; if (store.includes(nm)) note(`NAME STAYS IN THE STORE (thrown ${thrown.has(id)})`); if (rows.includes(nm)) note(`NAME STAYS IN A DATABASE (thrown ${thrown.has(id)})`); }
  for (const d of dbs) if (!d.endsWith(w.tab.now.get().shopId ?? '-') && ![...last].some((e) => d.endsWith(e.shopId))) note('A DATABASE OF AN OLD SHOP STAYS');
  expect([...bad].map(([what, s]) => `${what} after ${s}`)).toEqual([]);
}, 120000);
