// Random walks over the real page, judged by judge.ts. WALKS and WALK_SEED in the environment choose others, or one again.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { doubles, history, unasked, wrong } from './judge';
import { unuse, use, world, type Shop, type Wild } from './world';

beforeEach(use);
afterEach(unuse);
const from = Number(process.env.WALK_SEED ?? 1);
const seeds = Array.from({ length: Number(process.env.WALKS ?? 100) }, (_, i) => from + i);
function dice(seed: number) { let a = seed * 0x9e3779b9; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const counts = new Map<string, number>();

it.each(seeds)('walk %i', async (seed) => {
  const r = dice(seed);
  const w = world();
  const steps: string[] = [];
  const found = new Map<string, string>();
  const names: string[] = [];
  let forgot = false;
  /** Entries that a shop lost without a word, each with the shop that lost it. Only a yes of a person brings one back. */
  const lost = new Map<string, Shop>();
  /** Where in the log a person said yes to the question if it may be typed twice. */
  const yeses = new Map<string, number[]>();
  let born = 0;
  /** Without room a phone cannot write down that an entry was lost, so then an earlier yes can go on after a reload. */
  let wasFull = false;
  /** Each fault once, with the steps before it. */
  const note = (what: string) => { const k = what.replace(/[0-9a-f-]{36}/g, 'ID'); if (!found.has(k)) found.set(k, steps.slice(-6).join(' | ')); };
  w.latency = () => (r() < 0.06 ? 3000 + r() * 30000 : 30 + r() * 500);
  // For some visitors the first tries do not come through.
  if (r() < 0.15) for (const name of ['open_guest_shop', 'door', 'open_guest_shop']) w.plan.push({ name, status: 503, ms: 200 + r() * 3000 });
  w.open(); await w.quiet();
  /** What the person saved here, and in which shop. */
  const own = new Map<string, Shop | undefined>();
  const save = async () => { const name = `N${names.length} ${seed}`; names.push(name); const id = await w.save(name); if (id) own.set(id, w.shop); };
  const look = () => {
    const now = w.tab.now.get();
    for (const m of now.mine) {
      const s = w.says(m.id);
      counts.set(s.key, (counts.get(s.key) ?? 0) + 1);
      const bad = wrong(w.log, m.id, s);
      if (bad) note(bad);
      const job = now.page?.shopId === m.shopId ? now.page?.jobs.get(m.id) : undefined;
      if (job?.receipt && job.receipt.jobId !== m.id) note('a receipt of another entry');
      if (job?.reason && job.kind === 'add' && job.state === 'refused' && job.reason !== `NO TO ${m.id.slice(0, 8)}`) note('a reason of another entry');
    }
    // An entry stays in the list until it is surely saved or surely undone.
    for (const [id, shop] of own) if (shop && shop.id === now.shopId && ['waiting', 'typing', 'checking', 'refused', 'unsure'].includes(shop.jobs.get(id)?.state ?? '') && !now.mine.some((m) => m.id === id)) note('an open entry is not in the list');
    const h = history(w.log, 'x');
    const old = Date.now() - h.confirmed > 30200;
    if (old) {
      const all = [...now.page?.jobs.values() ?? []];
      if (all.some((j) => j.receipt)) note('a receipt without the right');
      // An own entry that is surely saved can have left the list a moment ago. Nothing of it stands there but its state.
      if (all.some((j) => !own.has(j.id) && !now.mine.some((m) => m.id === j.id))) note('an entry of others without the right');
      const { draft } = w.tab.phone;
      if (draft.newer || Object.keys(draft.row?.values ?? {}).length) note('a record without the right');
    }
    for (const [id, shop] of lost) if (shop.jobs.has(id)) { lost.delete(id); if (!wasFull) note('a lost entry is there again, and nobody said yes'); }
    for (; born < w.births.length; born++) { const b = w.births[born]!; if (!wasFull && unasked(w.log, b, yeses.get(b.id) ?? [])) note('an entry that the page had heard of went again without a yes'); }
    for (const shop of w.shops.values()) for (const d of doubles(shop, names)) note(d);
  };
  /** The person looked, wants it again, and says yes to the question if it may be typed twice. */
  const yes = async (id: string) => {
    // These buttons stand only under one that nobody could tell: Answer.tsx. One that went again by itself has none.
    const offered = () => ['unsure', 'set_aside'].includes(w.says(id).key);
    if (!offered()) return;
    await w.does(() => w.tab.phone.note('missing')); await w.does(() => w.tab.phone.tryAgain()); await w.pass(1500, look, 250);
    if (!w.tab.phone.twice || !offered()) return;
    yeses.set(id, [...yeses.get(id) ?? [], w.log.length]);
    lost.delete(id); await w.does(() => w.tab.phone.sendTwice()); await w.pass(1500, look, 250);
  };
  const acts: [number, string, () => Promise<unknown>][] = [
    [6, 'save', save],
    [0.5, 'a long list', async () => { for (let i = 0; i < 13; i++) { await save(); await w.pass(200); for (const j of [...w.shop?.jobs.values() ?? []]) if (r() < 0.5) for (let k = 0; k < 3; k++) await w.does(() => w.step(w.shop, j)); } }],
    [22, 'machine', async () => { const shop = w.shop; const all = [...shop?.jobs.values() ?? []].filter((j) => ['waiting', 'typing', 'checking'].includes(j.state)); if (all.length) { const j = all[Math.floor(r() * all.length)]!; await w.does(() => w.step(shop, j, r() < 0.1 ? 'refused' : r() < 0.05 ? 'unsure' : undefined)); } }],
    [6, 'undo by another', async () => { const shop = w.shop; const all = [...shop?.jobs.values() ?? []].filter((j) => j.kind === 'add' && j.state === 'saved'); if (!all.length) return; const t = all[Math.floor(r() * all.length)]!; const u = { id: crypto.randomUUID(), kind: 'undo' as const, state: 'checking' as const, v: 3, values: {}, target: t.id }; shop.jobs.set(u.id, u); await w.does(() => w.step(shop, u)); }],
    [3, 'restore by another', async () => { const shop = w.shop; if (!shop) return; const u = { id: crypto.randomUUID(), kind: 'restore' as const, state: 'checking' as const, v: 2, values: {} }; shop.jobs.set(u.id, u); await w.does(() => w.step(shop, u)); }],
    [5, 'own undo', async () => { const e = w.tab.phone.entry; if (!e) return; let p: Wild; await w.does(() => { void w.tab.phone.previewUndo(e.id).then((x) => { p = x; }); }); await w.pass(2500, look, 250); if (p) { for (const m of w.tab.now.get().mine) if (m.of === e.id) lost.delete(m.id); await w.does(() => { void w.tab.phone.undo(p); }); } }],
    [6, 'breaks', () => w.breaks()],
    [4, 'mute', async () => { if (w.tab.socket) w.tab.socket.mute = true; }],
    [3, 'gap', async () => { if (w.tab.socket) w.tab.socket.seq++; }],
    [3, 'offline', async () => { await w.online(false); await w.pass(r() * 20000, look, 500); await w.online(true); }],
    [3, 'rights', async () => { if (w.shop) w.shop.rights++; }],
    [6, 'trouble', async () => { const name = ['read_job', 'read_job', 'add_job', 'door', 'find_records', 'request_undo', 'preview_undo', 'wake'][Math.floor(r() * 8)]!; const how = r(); w.plan.push({ name, ...(how < 0.3 ? { status: [403, 500, 429, 503, 404][Math.floor(r() * 5)], ...(name === 'add_job' && { status: 503 }) } : how < 0.6 ? { lost: true } : how < 0.8 ? { net: true } : { ms: 20000 + r() * 15000 }) }); }],
    [5, 'open', async () => { const all = w.tab.phone.rows; if (all.length) await w.does(() => w.tab.phone.show(all[Math.floor(r() * all.length)]!.id)); }],
    [3, 'another', () => w.does(() => w.tab.phone.another())],
    [3, 'reload', () => w.reload()],
    [3, 'away', async () => { await w.looks(false); await w.pass(r() * 50000, undefined, 500); await w.looks(true); look(); }],
    [2, 'the computer sleeps before the first picture', async () => {
      await w.breaks();
      for (let i = 0; i < 30 && !w.tab.socket?.open; i++) await w.pass(100, look);
      await w.looks(false); vi.setSystemTime(Date.now() + 60000 + r() * 1200000);
      // What waited in the line can be there before the page hears that somebody looks again.
      if (r() < 0.5) await w.pass(400, undefined, 50);
      await w.looks(true); look();
    }],
    [2, 'the shop forgets an entry', async () => {
      const all = [...w.shop?.jobs.values() ?? []].filter((j) => j.kind !== 'restore' && w.tab.now.get().mine.some((m) => m.id === j.id));
      if (!all.length) return;
      const j = all[Math.floor(r() * all.length)]!;
      const { shop } = w; shop.jobs.delete(j.id); forgot = true;
      await w.does(() => w.tab.phone.show(j.id)); await w.pass(r() * 4000, look, 250);
      const said = w.says(j.id).key === 'unsure' && w.tab.now.get().mine.find((m) => m.id === j.id)?.gone && !shop.jobs.has(j.id);
      await w.does(() => w.tab.phone.another()); await w.does(() => w.tab.phone.show(j.id)); await w.pass(1500, look, 250);
      if (said && shop.jobs.has(j.id)) note('a forgotten entry went again without a yes');
      if (r() < 0.5) return;
      await yes(j.id);
    }],
    [2, 'the shop took it, forgot it, and says so late', async () => {
      if (!w.shop || w.tab.now.get().link === 'ended') return;
      // The line says nothing of it, so the slow answer is the first word.
      if (r() < 0.8 && w.tab.socket) w.tab.socket.mute = true;
      const name = r() < 0.6 ? 'add_job' : 'read_job';
      w.plan.unshift(...(name === 'read_job' ? [{ name: 'add_job', lost: true }] : []), { name, ms: 26000 + r() * 40000 });
      const went = Math.floor(r() * 4);
      let waits = true;
      w.answer = (called, a) => {
        const j = called === name && waits ? w.shop?.jobs.get((a.data as Wild)?.id) : undefined;
        if (!j || !names.at(-1) || j.values.name !== names.at(-1)) return a;
        waits = false; forgot = true;
        for (let i = 0; i < went; i++) w.step(w.shop, j, undefined, true);
        w.shop.jobs.delete(j.id);
        return { ...a, data: { ...(a.data as Wild), state: j.state, stateVersion: j.v, queuePosition: j.state === 'waiting' ? 0 : undefined, receipt: j.state === 'saved' ? j.receipt : undefined } };
      };
      await save();
      await w.pass(24000 + r() * 4000, look, 250);
      for (let i = Math.floor(r() * 5); i > 0; i--) w.plan.push({ name: 'add_job', status: 503 });
      await w.pass(r() * 50000, look, 250);
      // It had its chance. Later the shop would forget an entry that nobody asks about any more.
      waits = false;
    }],
    [3, 'the shop loses an entry', async () => {
      const { page, mine } = w.tab.now.get();
      const known = [...w.shop?.jobs.values() ?? []].filter((j) => (page?.book.get(j.id)?.version ?? 0) > 0 && mine.some((m) => m.id === j.id && m.taken));
      if (!known.length) return;
      const j = known[Math.floor(r() * known.length)]!;
      forgot = true; w.shop.jobs.delete(j.id); lost.set(j.id, w.shop);
      if (r() < 0.5) await w.breaks();
    }],
    [3, 'yes to a lost entry', async () => {
      const all = [...lost.keys()].filter((id) => w.tab.now.get().mine.some((m) => m.id === id && m.gone));
      if (!all.length) return;
      const id = all[Math.floor(r() * all.length)]!;
      await w.does(() => w.tab.phone.show(id)); await w.pass(3000, look, 250);
      // An answer of before can come in between. Then the page asks once more.
      if (w.says(id).key !== 'unsure') await w.pass(45000, look, 250);
      if (w.tab.now.get().link === 'ended' || w.shop !== lost.get(id)) return;
      if (w.says(id).key !== 'unsure') note(`a lost entry says ${w.says(id).key}`);
      await yes(id);
    }],
    [3, 'the computer sleeps, and its clocks too', async () => {
      const said = r() < 0.5;
      if (said) await w.looks(false);
      vi.setSystemTime(Date.now() + 20000 + r() * 900000);
      if (r() < 0.4) await w.pass(500, undefined, 50);
      if (said) await w.looks(true); else await w.pass(300, undefined, 50);
      look();
    }],
    [2, 'the door says no, and late', async () => {
      w.plan.push({ name: 'door', status: 403, ms: 1000 + r() * 6000 });
      await w.breaks(); await w.pass(1000, look);
      if (w.shop && r() < 0.5) w.shop.rights++;
      if (w.tab.now.get().link !== 'ended') await w.does(() => w.tab.phone.again());
    }],
    [3, 'find and open', async () => { let f: Wild; await w.does(() => { void w.tab.phone.find('ANN').then((x) => { f = x; }); }); await w.pass(1000, look, 250); if (f?.rows.length) await w.does(() => w.tab.phone.open(f.rows[0], f)); await w.write(`ANN ${seed}`); }],
    [2, 'save the change', async () => { if (w.tab.phone.draft.row) await w.does(() => w.tab.phone.save()); }],
    [1, 'the shop ends', async () => { if (w.shop && r() < 0.5) { w.shop.over = r() < 0.5 ? 410 : 401; for (const s of [...w.sockets]) if (s.shop === w.shop && s.open) await w.breaks(); } }],
    [2, 'again', async () => { if (w.tab.now.get().link === 'ended') await w.does(() => w.tab.phone.again()); }],
    [1, 'disk', async () => { w.disk.full = !w.disk.full; wasFull = true; }],
  ];
  const sum = acts.reduce((s, [n]) => s + n, 0);
  for (let i = 0; i < 70; i++) {
    let at = r() * sum;
    const [, name, run] = acts.find(([n]) => (at -= n) < 0)!;
    steps.push(name);
    await run(); look();
    await w.pass(r() < 0.1 ? 16000 : r() * 3000, look, 250);
  }
  // Now all is well again. Every entry has to come to its end, and the page says the truth.
  steps.push('calm');
  w.latency = () => 50; w.plan.length = 0; w.disk.full = false; await w.online(true); await w.looks(true);
  if (w.tab.now.get().link === 'ended') await w.does(() => w.tab.phone.again());
  // A shop that forgets says nothing of it. The next picture does not name the entry, and then the page asks.
  if (forgot) await w.breaks();
  for (let n = 0; n < 8; n++) { await w.pass(20000, look, 1000); for (const j of [...w.shop?.jobs.values() ?? []]) for (let k = 0; k < 3; k++) await w.does(() => w.step(w.shop, j)); }
  await w.does(() => w.tab.phone.another()); await w.does(() => w.tab.phone.showAll());
  await w.pass(70000, look, 1000);
  const now = w.tab.now.get();
  for (const m of now.mine) {
    if (m.shopId !== w.shop?.id || m.kind !== 'add' || now.link === 'ended') continue;
    const truth = w.shop.jobs.get(m.id)?.state ?? 'nowhere';
    const { key } = w.says(m.id);
    if (key !== truth && !(truth === 'nowhere' && ['dropped', 'refused', 'unsure'].includes(key))) note(`at the end it says ${key} and the truth is ${truth}`);
  }
  w.close();
  expect([...found].map(([what, when]) => `${what} after ${when}`)).toEqual([]);
}, 120000);
it('the walks came to the states that matter', () => { for (const key of ['saved', 'saved_at', 'undone', 'refreshing']) expect(counts.get(key) ?? 0, key).toBeGreaterThan(0); });
