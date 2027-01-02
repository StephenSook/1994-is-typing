// A second shop beside the one of test/whole, written by a reader who did not know that one: a model of the server by docs/plan/CONTRACT.md, the real page
// on it, and a log of all that reached the page.
import type { JobInSnapshot, RecordRow, UndoPreview, Vals } from '@1994/contract';
import { createHash } from 'node:crypto';
import { act, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { vi } from 'vitest';
import '../../src/phone/view/later';
import { openLine } from '../../src/app/line';
import { atRest, openNow, type Line, type NowStore } from '../../src/app/now';
import { customer, sccv } from '../../src/app/programs/sccv';
import { statusOf, usePhone, type PhoneModel } from '../../src/app/usePhone';
import { receiptFor } from '../../src/draft-assets/recorded';
import { startPractice } from '../../src/app/startPractice';
import { openSession, type Session, type Store } from '../../src/session';
import { loadWords } from '../../src/words';

/** What goes over the wire has no type before the page has read it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Wild = any;
export const words = await loadWords('en');
export const LATER = '2099-01-01T00:00:00Z';
export const MACHINE = 'the machine';

interface SJob { id: string; kind: 'add' | 'edit' | 'undo' | 'restore'; state: JobInSnapshot['state']; v: number; values: Vals; row?: { key: string; rowVersion: number }; target?: string; reason?: string; receipt?: Wild; key?: string }
export interface Shop { id: string; jobs: Map<string, SJob>; head: number; eventNo: number; rights: number; over?: 401 | 410; records: Map<string, RecordRow>; previews: Map<string, UndoPreview>; next: number }
interface Wire { onmessage: Wild; onclose: Wild; onerror: Wild; open: boolean; seq: number; mute?: boolean; shop: Shop; pictured?: boolean; last?: number; send(text: string): void; close(): void }
type Answer = { data: unknown; error: { code?: string; details?: string } | null; status?: number };
/** What reached the page, in its order. */
export type Log =
  | { t: 'ask'; n: number; at: number; id: string } | { t: 'answer'; n: number; at: number; asked: number; id: string; job: Wild }
  | { t: 'none'; n: number; at: number; asked: number; id: string } | { t: 'no'; at: number; status: number; name: string } | { t: 'msg'; at: number; line: number; born?: number; /** The place in the log where a sending went out, for its answer. */ sent?: number; e: Wild; gap: boolean } | { t: 'end'; at: number; line: number }
  | { t: 'offline'; at: number } | { t: 'call'; at: number; name: string; status?: number } | { t: 'reload'; at: number };

/** An entry that a shop took as a new one, and the place in the log where its sending left the page. */
export interface Birth { id: string; sent: number; at: number }

export function use() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], now: Date.UTC(2027, 0, 1) });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (_, data) => new Uint8Array(createHash('sha256').update(new Uint8Array(data as ArrayBuffer)).digest()).buffer);
  for (const name of ['error', 'warn'] as const) vi.spyOn(console, name).mockImplementation(() => undefined);
}
export function unuse() {
  vi.useRealTimers();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
}

export function world() {
  const kept = new Map<string, string>();
  const shops = new Map<string, Shop>();
  const births: Birth[] = [];
  const log: Log[] = [];
  const disk = { full: false };
  /** What happens to the next calls, by name: what the shop says in place of its answer, and how long it takes. lost: it does the work and the answer never comes. */
  const plan: { name: string; status?: number; details?: string; code?: string; ms?: number; lost?: boolean; always?: boolean; net?: boolean }[] = [];
  let latency = () => 50;
  let doorSees: 'everything' | 'no_screen' = 'everything';
  let n = 0;
  let lines = 0;
  let tab!: { dead: boolean; session: Session; now: NowStore; line: Line; phone: PhoneModel; root: Root; socket?: Wire; opens: () => Line };
  const seen = { doors: 0, pictures: 0 };
  let doorSays: object | undefined;
  let changed = (_: string, a: Answer): Answer => a;

  function newShop(): Shop {
    const shop: Shop = { id: crypto.randomUUID(), jobs: new Map(), head: 1, eventNo: 1, rights: 1, records: new Map(), previews: new Map(), next: 901 };
    shop.records.set('23', { rev: 0, formId: customer.id, key: '23', rowVersion: 1, hash: '1'.repeat(64), copy: 'c'.repeat(64), values: { code: '23', name: 'SAMPLE, ANN', address: '1 WAY', city: 'RECIFE', postcode: '50010-000', state: 'PE' } });
    shops.set(shop.id, shop);
    return shop;
  }
  /** The screen showed what was sent. */
  const receiptOf = (j: SJob) => { const whole = receiptFor(j.id, j.values) as Wild; return { ...whole, fields: whole.fields.map((f: Wild) => (f.key === 'code' ? f : { ...f, shown: f.asked })) }; };
  const open3 = new Set(['waiting', 'typing', 'checking']);
  const wireJob = (j: SJob, receipt: boolean) => ({
    id: j.id, kind: j.kind, state: j.state, stateVersion: j.v, ...(j.state === 'waiting' && { queuePosition: 0 }), ...(j.reason && j.state !== 'saved' && { reason: j.reason }), ...(receipt && j.receipt && !open3.has(j.state) && { receipt: j.receipt }),
  });
  const sockets = new Set<Wire>();
  function say(shop: Shop, e: object, late = latency()) {
    for (const s of sockets) if (s.shop === shop && s.open) {
      const text = { ...e, shopId: shop.id, fence: 2, seq: ++s.seq };
      const own = tab;
      // A socket keeps the order.
      const wait = (s.last = Math.max(s.last ?? 0, Date.now() + late)) - Date.now();
      setTimeout(() => {
        if (own.dead || !s.open || s.mute || !s.onmessage) return;
        const last = [...log].reverse().find((l) => l.t === 'msg' && l.line === (s as Wild).line) as Wild;
        log.push({ t: 'msg', at: Date.now(), line: (s as Wild).line, born: (s as Wild).born, e: text, gap: !!last && (text as Wild).seq > last.e.seq + 1 });
        s.onmessage.call(s, new MessageEvent('message', { data: JSON.stringify(text) }));
      }, wait);
    }
  }
  const snapshot = (shop: Shop) => ({ t: 'snapshot', headRev: shop.head, eventNo: shop.eventNo, rightsVersion: shop.rights, power: 'on', paused: false, jobs: [...shop.jobs.values()].slice(-40).map((j) => wireJob(j, false)) });
  function move(shop: Shop, j: SJob, to: SJob['state'], more: Partial<SJob> = {}, quiet = false) {
    Object.assign(j, { state: to, v: j.v + 1, reason: undefined }, more);
    shop.eventNo++;
    if (!quiet) say(shop, { t: 'job', headRev: shop.head, ...wireJob(j, false) });
  }
  /** The machine goes one step on with a job. */
  function step(shop: Shop, j: SJob, how?: 'refused' | 'unsure', quiet = false) {
    if (j.state === 'waiting') return move(shop, j, 'typing', {}, quiet);
    if (j.state === 'typing') return how === 'refused' ? move(shop, j, 'refused', { reason: `NO TO ${j.id.slice(0, 8)}` }, quiet) : move(shop, j, 'checking', {}, quiet);
    if (j.state !== 'checking') return;
    if (how) return move(shop, j, how, { reason: how === 'refused' ? `NO TO ${j.id.slice(0, 8)}` : 'strange_screen' }, quiet);
    if (j.kind === 'add') {
      const key = String(shop.next++);
      shop.head++;
      const whole = receiptOf(j);
      const receipt = { ...whole, rev: shop.head, changedRowKey: key, fields: whole.fields.map((f: Wild) => (f.key === 'code' ? { ...f, shown: key, found: key } : f)) };
      shop.records.set(key, { rev: shop.head, formId: customer.id, key, rowVersion: 1, hash: createHash('sha256').update(key + JSON.stringify(j.values)).digest('hex'), copy: 'c'.repeat(64), values: { ...j.values, code: key } });
      return move(shop, j, 'saved', { receipt, key }, quiet);
    }
    if (j.kind === 'edit') {
      const row = shop.records.get(j.row!.key);
      if (!row || row.rowVersion !== j.row!.rowVersion) return move(shop, j, 'conflict', {}, quiet);
      shop.head++;
      change(shop, row.key, j.values, quiet);
      const whole = receiptOf(j);
      return move(shop, j, 'saved', { key: row.key, receipt: { ...whole, kind: 'edit', rev: shop.head, rowsAfter: whole.rowsBefore, changedRowKey: row.key, fields: whole.fields.filter((f: Wild) => f.key in j.values) } }, quiet);
    }
    const target = j.kind === 'undo' ? shop.jobs.get(j.target!) : undefined;
    if (j.kind === 'undo' && target?.state !== 'saved') return move(shop, j, 'conflict', {}, quiet);
    shop.head++;
    if (target) { shop.records.delete(target.key!); move(shop, target, 'undone', {}, quiet); }
    const receipt = j.kind === 'undo' ? { jobId: j.id, place: 'cloud', kind: 'undo', rev: shop.head, device: 'phone', file: 'CVBCLIEN.DBF', targetJobId: j.target, goneRowKey: target!.key, laterJobsSame: true, rowsBefore: 23, rowsAfter: 22, ms: 900, hidden: [], fields: [] } : { jobId: j.id, place: 'cloud', kind: 'restore', rev: shop.head, device: 'phone', ms: 9, sameAsRev: 1, hidden: [], fields: [] };
    return move(shop, j, 'saved', { receipt }, quiet);
  }
  function change(shop: Shop, key: string, values: Vals, quiet = false) {
    const row = shop.records.get(key)!;
    const next = { ...row, rev: shop.head, rowVersion: row.rowVersion + 1, hash: createHash('sha256').update(`${key}${row.rowVersion}${JSON.stringify(values)}`).digest('hex'), values: { ...row.values, ...values } };
    shop.records.set(key, next);
    shop.eventNo++;
    const { rev, formId, rowVersion, hash } = next;
    if (!quiet) say(shop, { t: 'record', op: 'upsert', rev, formId, key, rowVersion, hash, values: next.values });
  }

  function serve(name: string, args: Wild): Answer {
    if (name === 'open_guest_shop') { const shop = newShop(); return { data: { shopId: shop.id, guestCredential: 'x'.repeat(24), endsAt: LATER }, error: null }; }
    const shop = shops.get(args.shop_id)!;
    if (shop.over) return { data: null, error: { code: 'PT', details: '' }, status: shop.over };
    const give = (j: SJob | undefined) => ({ data: j ? { ...wireJob(j, true), ...(j.kind === 'undo' && j.receipt && { targetJobId: j.target }), shopId: shop.id, rightsVersion: shop.rights } : null, error: null });
    const no = (status: number, details: string): Answer => ({ data: null, error: { code: 'PT409', details }, status });
    const make = (j: SJob) => { shop.jobs.set(j.id, j); shop.eventNo++; say(shop, { t: 'job', headRev: shop.head, ...wireJob(j, false) }); return give(j); };
    switch (name) {
      case 'read_job': return give(shop.jobs.get(args.job_id));
      case 'add_job': {
        const { id, kind, values, editsRow } = args.job;
        const had = shop.jobs.get(id);
        return had ? give(had) : make({ id, kind, state: 'waiting', v: 1, values, ...(editsRow && { row: editsRow }) });
      }
      case 'find_records': return { data: [...shop.records.values()].filter((r) => r.key === args.query || JSON.stringify(r.values).includes(args.query)), error: null };
      case 'preview_undo': {
        const j = shop.jobs.get(args.target_job_id);
        if (j?.kind !== 'add' || j.state !== 'saved') return no(409, 'not_saved');
        if (args.expected_head !== shop.head) return no(409, 'book_moved');
        const preview = { previewId: crypto.randomUUID(), targetJobId: j.id, expectedHead: shop.head, laterJobs: 0, endsAt: LATER, gone: [{ file: 'CVBCLIEN.DBF', rowNumber: 23, key: j.key!, before: { code: j.key!, name: j.values.name! }, after: null, beforeBytes: null, afterBytes: null }] } as unknown as UndoPreview;
        shop.previews.set(preview.previewId, preview);
        return { data: preview, error: null };
      }
      case 'request_undo': {
        const had = shop.jobs.get(args.request_id);
        if (had) return give(had);
        const preview = shop.previews.get(args.preview_id);
        if (!preview) return no(409, 'no_preview');
        if (preview.expectedHead !== shop.head) return no(409, 'book_moved');
        return make({ id: args.request_id, kind: 'undo', state: 'waiting', v: 1, values: {}, target: preview.targetJobId });
      }
      default: throw Error(name);
    }
  }
  const planFor = (name: string) => { const at = plan.findIndex((p) => p.name === name); return at < 0 ? undefined : plan[at]!.always ? plan[at] : plan.splice(at, 1)[0]; };

  function open() {
    const own = { dead: false } as typeof tab;
    const store: Store = {
      getItem: (k) => (own.dead ? null : kept.get(k) ?? null), removeItem: (k) => { if (!own.dead) kept.delete(k); }, key: (k) => (own.dead ? null : [...kept.keys()][k] ?? null), get length() { return own.dead ? 0 : kept.size; },
      setItem: (k, v) => { if (own.dead) throw Error('gone'); if (disk.full && v.length > (kept.get(k)?.length ?? 0)) throw new DOMException('no', 'QuotaExceededError'); kept.set(k, v); },
    };
    const session = openSession(() => store);
    if (session.sample() === null) session.keepSample('none');
    const now = openNow(atRest(true, session.mine(), session.toGo()));
    const offline = () => !navigator.onLine;
    const rpc = (name: string, args: Wild) => new Promise<Answer>((done) => {
      const p = planFor(name);
      const ask = ++n;
      if (name === 'read_job') log.push({ t: 'ask', n: ask, at: Date.now(), id: args.job_id });
      const [asked, sent] = [Date.now(), log.length];
      const give = (a: Answer, ms: number) => setTimeout(() => {
        if (own.dead) return;
        if (a.error && a.status) log.push({ t: 'no', at: Date.now(), status: a.status, name });
        else if (!a.error && a.data && typeof a.data === 'object' && 'stateVersion' in a.data) log.push(name === 'read_job' ? { t: 'answer', n: ask, at: Date.now(), asked, id: args.job_id, job: a.data } : { t: 'msg', at: Date.now(), line: 0, sent, e: { t: 'job', ...a.data }, gap: false });
        else if (name === 'read_job' && !a.error && a.data === null) log.push({ t: 'none', n: ask, at: Date.now(), asked, id: args.job_id });
        log.push({ t: 'call', at: Date.now(), name, status: a.status });
        done(a);
      }, ms);
      const net: Answer = { data: null, error: { code: '' }, status: 0 };
      if (offline() || p?.net) return give(net, 20);
      if (p?.status) return give({ data: null, error: { code: p.code ?? '', details: p.details }, status: p.status }, p.ms ?? latency());
      setTimeout(() => { const had = name !== 'add_job' || shops.get(args.shop_id)?.jobs.has(args.job.id); const a = serve(name, args); if (!had && a.data) births.push({ id: args.job.id, sent, at: asked }); const b = changed(name, a); if (!p?.lost) give(JSON.parse(JSON.stringify(b)), p?.ms ?? latency()); else give(net, p.ms ?? 1000); }, latency() / 2);
    });
    const request = (url: string, init: RequestInit) => new Promise<Response>((done, fail) => {
      const path = new URL(url).pathname.slice(1);
      const p = planFor(path);
      const { shopId } = JSON.parse(String(init.body)) as { shopId: string };
      if (path === 'door') seen.doors++;
      setTimeout(() => {
        if (own.dead) return;
        if (offline() || p?.net) return fail(new TypeError('Failed to fetch'));
        const shop = shops.get(shopId)!;
        const status = p?.status ?? shop.over;
        log.push({ t: 'call', at: Date.now(), name: path, status });
        if (status) { log.push({ t: 'no', at: Date.now(), status, name: path }); return done(new Response(null, { status })); }
        if (path !== 'door') return done(Response.json({ state: 'starting' }, { status: 202 }));
        if (doorSays) return done(Response.json(doorSays, { status: 503 }));
        return done(Response.json({ source: 'aws', url: `wss://machine.example/${shopId}`, token: 't', port: 8080, endsAt: LATER, sees: doorSees }));
      }, p?.ms ?? latency());
    });
    class Socket implements Wire {
      onmessage: Wild = null; onclose: Wild = null; onerror: Wild = null; open = true; seq = 0; mute?: boolean; last?: number; shop: Shop; line = ++lines; born = Date.now();
      constructor(url: string) {
        this.shop = shops.get(url.split('/').at(-1)!)!;
        own.socket = this; sockets.add(this);
        setTimeout(() => { if (this.open) { seen.pictures++; sayTo(this, snapshot(this.shop)); } }, latency());
      }
      send(text: string) { const m = JSON.parse(text) as { t: string }; if (this.mute || !this.open) return; if (m.t === 'here') sayTo(this, { t: 'here' }); if (m.t === 'need_snapshot') sayTo(this, snapshot(this.shop)); }
      close() { if (this.open) { this.open = false; sockets.delete(this); log.push({ t: 'end', at: Date.now(), line: this.line }); } }
    }
    const sayTo = (s: Wire, e: object) => { const others = [...sockets].filter((x) => x !== s); for (const o of others) sockets.delete(o); say(s.shop, e); for (const o of others) sockets.add(o); };
    const clock = { now: Date.now, later: (ms: number, run: () => Promise<void>) => { const t = setTimeout(() => void run(), ms); return () => clearTimeout(t); } };
    own.opens = () => openLine({ addresses: { url: '', key: '', gate: 'https://gate.example' }, session, now, form: customer, rpc, request, Socket: Socket as Wild, clock });
    const line = own.opens();
    Object.assign(own, { session, now, line });
    // As in useLine.ts it stays the same function, so no effect runs again only because the page was drawn.
    const toLine = async () => own.line;
    function Phone() {
      const said = useSyncExternalStore(now.subscribe, now.get);
      own.phone = usePhone({ store: now, now: said, session, line: toLine, practise: () => undefined, form: customer, program: sccv, words, forgotten: false, forget: async () => undefined, entries: () => session.entries() });
      return null;
    }
    own.root = createRoot(document.createElement('div'));
    tab = own;
    act(() => own.root.render(<Phone />));
  }
  const quiet = (times = 12) => act(async () => { for (let i = 0; i < times; i++) await new Promise<void>((done) => { setImmediate(done); }); });
  const does = async (run: () => unknown) => { await act(async () => { await run(); }); await quiet(); };
  async function pass(ms: number, each?: () => void, grain = 100) { for (let gone = 0; gone < ms; gone += grain) { await act(async () => { vi.advanceTimersByTime(grain); }); await quiet(4); each?.(); } }
  const api = {
    log, kept, shops, plan, disk, sockets, seen, open, quiet, does, pass, step, move, change, say,
    births, get tab() { return tab; }, get lines() { return lines; },
    set latency(f: () => number) { latency = f; }, set sees(s: typeof doorSees) { doorSees = s; }, set answer(f: typeof changed) { changed = f; }, set door(d: object | undefined) { doorSays = d; },
    get shop() { return shops.get(tab.now.get().shopId!)!; },
    job: (id: string) => shops.get(tab.session.mine().find((m) => m.id === id)?.shopId ?? '')?.jobs.get(id),
    says: (id: string) => statusOf(tab.now.get(), id, words, sccv),
    async reload() {
      tab.dead = true; tab.line.close(); act(() => tab.root.unmount());
      for (const s of sockets) s.open = false; sockets.clear();
      log.push({ t: 'reload', at: Date.now() });
      open(); await quiet();
    },
    /** The line closes, and the browser hears it. */
    async breaks() { const s = tab.socket; if (!s?.open) return; s.open = false; sockets.delete(s); log.push({ t: 'end', at: Date.now(), line: (s as Wild).line }); await does(() => s.onclose?.call(s, new CloseEvent('close'))); },
    async online(on: boolean) { Object.defineProperty(navigator, 'onLine', { configurable: true, value: on }); if (!on) log.push({ t: 'offline', at: Date.now() }); await does(() => { window.dispatchEvent(new Event(on ? 'online' : 'offline')); }); },
    async looks(on: boolean) { Object.defineProperty(document, 'visibilityState', { configurable: true, value: on ? 'visible' : 'hidden' }); await does(() => { document.dispatchEvent(new Event('visibilitychange')); }); },
    /** The machine says something that nobody can read. */
    async noise() { const s = tab.socket!; s.seq++; await does(() => s.onmessage.call(s, new MessageEvent('message', { data: '{"t":"snapshot","jobs":[' }))); },
    /** The person tries the copy in this browser, it does not start, and the page goes back to the shop. */
    async practises() {
      const { now, session, line } = tab;
      let back!: () => void;
      const gone = new Promise<void>((done) => { back = done; });
      await does(() => startPractice({ now, session, newBook: false, leave: () => line.close(), practise: () => Promise.reject(Error('no')), open: (how, who) => how({ now, session: who, form: customer, onError: () => undefined }), cloud: async () => { back(); } }));
      await does(() => gone);
      tab.line = tab.opens();
    },
    async write(name: string, more: Vals = {}) { for (const [k, v] of Object.entries({ name, ...more })) await does(() => tab.phone.change(k, v)); },
    async save(name: string) {
      await does(() => tab.phone.another()); await api.write(name, { postcode: '50010000', state: 'PE' }); await does(() => tab.phone.save());
      return tab.phone.entry?.id;
    },
    async run(id: string, how?: 'refused' | 'unsure') { const j = api.job(id)!; for (let i = 0; i < 3; i++) { await does(() => step(api.shop, j, how && i === 2 ? how : undefined)); await pass(300); } },
    close() { tab.dead = true; tab.line.close(); act(() => tab.root.unmount()); },
  };
  return api;
}
