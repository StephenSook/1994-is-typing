// Random orders with a judge of its own, written by a reviewer from docs/plan/CONTRACT.md, rules 1 to 18, and not from our code. So it finds what the judge of walk.test.ts has wrong too.
// It begins where a page that took a look at an entry for a yes went wrong four times. SEED and ORDERS choose which ones, and SHOW=1 tells about each fault.
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { unuse, use, world, type Wild } from './world';
beforeEach(use); afterEach(unuse);
const from = Number(process.env.SEED ?? 5245), many = Number(process.env.ORDERS ?? 80);
const S = 1000;
const dice = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; let x = s; x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d) >>> 0; x ^= x >>> 12; return (x >>> 0) / 4294967296; };
const total = { checks: 0, plain: 0, nulls: 0, oldAfterNull: 0, yes: 0, lost: 0, again: 0, race: 0 };
it.each(Array.from({ length: many }, (_, i) => from + i))('order %i', async (seed) => {
  const r = dice(seed * 7919); for (let i = 0; i < 5; i++) r();
  const w = world(); const bad = new Map<string, string>(); const steps: string[] = [];
  const note = (k: string) => { if (!bad.has(k)) bad.set(k, steps.slice(-7).join(' | ')); };
  w.latency = () => (r() < 0.1 ? 2000 + r() * 40000 : 30 + r() * 300);
  w.open(); await w.quiet(); for (let i = 0; i < 90 && !w.shop; i++) await w.pass(1000); await w.pass(2000);
  // The next slow answer tells of an entry that went on already, and the shop forgets it right after.
  let trick: string | undefined;
  w.answer = (called, a) => {
    if (!trick || called !== trick || !a.data) return a;
    trick = undefined;
    const j = w.shop.jobs.get((a.data as Wild).id); if (!j) return a;
    const quiet = r() < 0.7; for (let i = Math.floor(r() * 4); i > 0; i--) w.step(w.shop, j, undefined, quiet);
    let done = false; const go = () => { if (!done) { done = true; lose(j.id); } }; timers.push(go); setTimeout(go, r() * 20000);
    return { ...a, data: { ...(a.data as Wild), state: j.state, stateVersion: j.v, queuePosition: j.state === 'waiting' ? 0 : undefined, receipt: ['saved', 'undone'].includes(j.state) ? j.receipt : undefined } };
  };
  const ids: string[] = []; const lives = new Map<string, Wild[]>(); const wasLost = new Set<string>();
  const lastLost = new Map<string, number>(), born = new Map<string, number>(); const timers: (() => void)[] = []; const lose = (id: string) => { if (w.shop?.jobs.delete(id)) { total.lost++; lastLost.set(id, w.log.length); } };
  /** The last log place where a question went out that got a null in time (nothing else heard of it between). */
  const nullsOf = (id: string) => { const res: number[] = []; w.log.forEach((l, i) => { if (l.t !== 'none' || l.id !== id || l.at - l.asked >= 25 * S) return; const q = w.log.findIndex((x) => x.t === 'ask' && x.n === l.n); const between = w.log.slice(q + 1, i).some((x) => x.t === 'end' || (x.t === 'msg' && (x.e.t === 'snapshot' || x.gap || x.e.id === id))); if (!between) res.push(i); }); return res; };
  const yesAt = new Map<string, number[]>(); let seenBirths = 0;
  const words = (id: string) => w.log.flatMap((l: Wild, i) => { const e = l.t === 'answer' ? l.job : l.t === 'msg' ? (l.e.t === 'snapshot' ? l.e.jobs.find((j: Wild) => j.id === id) : l.e) : undefined; return e?.id === id ? [{ i, from: l.t === 'answer' ? w.log.findIndex((x) => x.t === 'ask' && x.n === l.n) : l.sent ?? i }] : []; });
  const judge = () => {
    // Rule 18 as it is now: once it is known that the shop had it, only a yes sends it. A word after the last yes asks anew, whatever it is about.
    for (; seenBirths < w.births.length; seenBirths++) {
      const b = w.births[seenBirths]!; const yes = (yesAt.get(b.id) ?? []).filter((y) => y <= b.sent).at(-1) ?? -1;
      const news = words(b.id).filter((h) => h.i < b.sent && h.i >= yes && w.log[h.i]!.at < b.at - 250);
      if (news.length && process.env.SHOW) process.stderr.write(`\nFAULT ${b.id.slice(0, 4)} sent@${b.sent} at ${b.at} yeses ${yesAt.get(b.id)} news ${JSON.stringify(news)} entry ${JSON.stringify({ ...w.tab.session.mine().find((m) => m.id === b.id), values: 0, send: 0 })}\n${w.log.map((l: Wild, i) => [i, l]).filter(([i, l]: Wild) => i > b.sent - 60 && (l.id === b.id || l.job?.id === b.id || l.e?.id === b.id || ['end', 'reload', 'offline', 'no'].includes(l.t) || l.e?.t === 'snapshot')).map(([i, l]: Wild) => `${i} ${l.t} ${(l.at - b.at) / 1000} ${l.name ?? ''}${l.status ?? ''} ${l.asked ? `asked ${(l.asked - b.at) / 1000}` : ''} ${l.job ? `${l.job.state}${l.job.stateVersion} r${l.job.rightsVersion}` : l.e?.state ? `${l.e.state}${l.e.stateVersion}` : ''} ${l.e?.t === 'snapshot' ? `pic line${l.line} r${l.e.rightsVersion} born ${(l.born - b.at) / 1000} ${l.e.jobs.map((j: Wild) => j.id.slice(0, 4) + j.state)}` : ''} ${l.gap ? 'GAP' : ''} ${l.sent ?? ''}`).join('\n')}\n`);
      if (news.length) note('SENT AGAIN WITHOUT A YES');
      const race = words(b.id).filter((h) => h.i >= b.sent && h.from < b.sent); if (race.length) total.race++;
    }
    for (const id of ids) {
      total.checks++;
      const { key } = w.says(id);
      const job = w.shop?.jobs.get(id);
      const all = lives.get(id)!;
      if (job && all.at(-1) !== job) {
        if (all.length) total.again++;
        all.push(job); born.set(id, lastLost.get(id) ?? 0);
      }
      if (key !== 'saved' && key !== 'undone') continue;
      total.plain++;
      const cut = nullsOf(id).at(-1) ?? -1;
      // Rule "only an answer proves": in time, asked after the last null, no disturbance after its question.
      const ok = w.log.some((l, i) => {
        if (l.t !== 'answer' || l.id !== id || l.job.state !== key || l.at - l.asked >= 25 * S || Date.now() < l.at) return false;
        const q = w.log.findIndex((x) => x.t === 'ask' && x.n === l.n);
        if (q < cut) return false;
        return !w.log.slice(q + 1).some((x, k) => {
          if (x.t === 'end' || x.t === 'offline' || x.t === 'reload') return true;
          const at = q + 1 + k;
          if (x.t === 'msg') return x.gap || x.e.t === 'snapshot' || (x.e.id === id && x.e.stateVersion > l.job.stateVersion && (x.sent ?? at) > cut) || (x.e.kind === 'restore' && x.e.state === 'saved');
          return at !== i && x.t === 'answer' && x.id === id && x.job.stateVersion > l.job.stateVersion;
        });
      });
      if (!ok) note(`${key} without a proof`);
    }
    for (const id of ids) { const j = w.shop?.jobs.get(id); if (!j && lives.get(id)!.length && !wasLost.has(id)) wasLost.add(id); }
  };
  const pass = (ms: number) => w.pass(ms, judge, 250);
  const save = async () => { const id = await w.save(`N${ids.length}`); if (id && !ids.includes(id)) { ids.push(id); lives.set(id, []); } };
  const pick = () => ids[Math.floor(r() * ids.length)]!;
  const slow = () => 26000 + r() * 40000;
  const acts: [number, string, () => Promise<unknown>][] = [
    [3, 'save', async () => { if (ids.length < 3) await save(); }],
    [3, 'save, slow answer', async () => { if (ids.length < 3) { w.plan.push({ name: 'add_job', ms: slow() }); await save(); } }],
    [2, 'save, no answer', async () => { if (ids.length < 3) { w.plan.push({ name: 'add_job', lost: true }); await save(); } }],
    [9, 'old life, sending', async () => { if (ids.length > 3) return; if (r() < 0.6 && w.tab.socket) w.tab.socket.mute = true; trick = 'add_job'; w.plan.unshift({ name: 'add_job', ms: slow() }); await save(); await pass(24000 + r() * 4000); if (r() < 0.5) for (let i = 0; i < 2 + r() * 4; i++) w.plan.push({ name: 'add_job', status: 503 }); await pass(20000); }],
    [9, 'old life, question', async () => { const id = pick(); trick = 'read_job'; w.plan.unshift({ name: 'read_job', ms: slow() }); await w.does(() => w.tab.phone.show(id)); await w.breaks(); await pass(27000 + r() * 20000); }],
    [6, 'step', async () => { const j = w.job(pick()); if (j) await w.does(() => w.step(w.shop, j, undefined, r() < 0.4)); }],
    [4, 'run', async () => { const j = w.job(pick()); if (j) for (let i = 0; i < 3; i++) await w.does(() => w.step(w.shop, j, undefined, r() < 0.4)); }],
    [5, 'lose', async () => { const id = pick(); lose(id); }],
    [4, 'slow question', async () => { w.plan.push({ name: 'read_job', ms: r() < 0.5 ? slow() : 5000 + r() * 19000 }); }],
    [3, 'adds fail', async () => { for (let i = 0; i < 1 + r() * 5; i++) w.plan.push({ name: 'add_job', status: 503 }); }],
    [4, 'breaks', () => w.breaks()],
    [3, 'mute', async () => { if (w.tab.socket) w.tab.socket.mute = true; }],
    [2, 'gap', async () => { if (w.tab.socket) w.tab.socket.seq++; }],
    [2, 'rights', async () => { if (w.shop) w.shop.rights++; }],
    [2, 'reload', () => w.reload()],
    [2, 'offline', async () => { await w.online(false); await pass(r() * 9000); await w.online(true); }],
    [4, 'sleeps', async () => { await w.looks(false); vi.setSystemTime(Date.now() + 20000 + r() * 300000); if (r() < 0.5) await w.pass(400, undefined, 50); await w.looks(true); }],
    [3, 'open', () => w.does(() => w.tab.phone.show(pick()))],
    [3, 'page look', () => w.does(() => w.tab.phone.askNow())],
    [6, 'person again', async () => { const id = pick(); await w.does(() => w.tab.phone.show(id)); await pass(500); if (w.says(id).key !== 'unsure') return; await w.does(() => w.tab.phone.note('missing')); await w.does(() => w.tab.phone.tryAgain()); await pass(1500); if (w.tab.phone.twice && w.says(id).key === 'unsure') { total.yes++; yesAt.set(id, [...yesAt.get(id) ?? [], w.log.length]); await w.does(() => w.tab.phone.sendTwice()); } }],
  ];
  const sum = acts.reduce((a, [n]) => a + n, 0);
  await save();
  for (let i = 0; i < 24; i++) { let at = r() * sum; const [, name, run] = acts.find(([n]) => (at -= n) < 0)!; steps.push(name); await run(); judge(); await pass(r() < 0.3 ? 12000 + r() * 16000 : r() * 2500); }
  steps.push('calm'); trick = undefined; for (const t of timers) t(); await pass(40000); w.latency = () => 50; w.plan.length = 0; await w.online(true); await w.breaks();
  for (let n = 0; n < 6; n++) { await w.pass(20000, judge, 1000); for (const id of ids) { const j = w.job(id); if (j) for (let k = 0; k < 3; k++) await w.does(() => w.step(w.shop, j)); } }
  await w.does(() => w.tab.phone.another()); await w.does(() => w.tab.phone.showAll()); await w.pass(65000, judge, 1000);
  for (const id of ids) { const truth = w.job(id)?.state ?? 'nowhere'; const { key } = w.says(id); if (key !== truth && !(truth === 'nowhere' && ['unsure', 'dropped'].includes(key))) note(`at the end ${key}, truth ${truth}`); }
  for (const id of ids) { const ns = nullsOf(id); total.nulls += ns.length; w.log.forEach((l, i) => { const q = l.t === 'answer' && l.id === id ? w.log.findIndex((x) => x.t === 'ask' && x.n === l.n) : l.t === 'msg' && l.sent !== undefined && l.e.id === id ? l.sent : undefined; if (q !== undefined && ns.some((n) => q <= n && n < i)) total.oldAfterNull++; }); }
  w.close();
  expect([...bad].map(([what, s]) => `${what} after ${s}`)).toEqual([]);
}, 120000);
/** Without old answers and without a yes the orders would prove nothing about them. Each floor is well under what 80 orders have from any start that was tried. */
afterAll(() => { if (many >= 80) for (const [what, least] of [['checks', 100000], ['nulls', 400], ['oldAfterNull', 50], ['yes', 10]] as const) expect(total[what], what).toBeGreaterThanOrEqual(least * Math.floor(many / 80)); });
