// The real line of the page, with a stand-in for the database, the door and the socket.
import type { JobInSnapshot, JobKind, LiveEvent, ReceiptView } from '@1994/contract';
import { expect, vi } from 'vitest';
import { receiptFor } from '../../src/draft-assets/recorded';
import { openLine } from '../../src/app/line';
import { atRest, openNow } from '../../src/app/now';
import { customer } from '../../src/app/programs/sccv';
import { openSession, type Mine } from '../../src/session';
import { storeOn } from '../map-store';

export const LATER = '2099-01-01T00:00:00Z';
type Bare = LiveEvent extends infer E ? (E extends unknown ? Omit<E, 'shopId' | 'fence' | 'seq'> : never) : never;
type Job = { id: string; kind: JobKind; shopId: string };

export const waitingJob = (job: Pick<Job, 'id' | 'kind'>): JobInSnapshot => ({ id: job.id, kind: job.kind, state: 'waiting', stateVersion: 1, queuePosition: 0 });

/** One browser with the real line. Every guest shop that it asks for is a new one, and the test can end a shop. `computer`: the door gives one, so the test can speak as the machine. */
export function phone({ computer = false, clock, ends = () => LATER, cut }: { computer?: boolean; clock?: Pick<Timers, 'now' | 'later'> & { server?: () => number | undefined; steady?: () => number }; ends?: () => string; /** Answers what is asked about the power. */ cut?: (url: string, init: RequestInit) => Promise<Response> } = {}) {
  const all = new Map<string, string>();
  /** What this browser refuses to write. */
  const full = { of: (_name: string) => false };
  const store = storeOn(all, { setItem: (n, v) => { if (full.of(n)) throw new DOMException('no room', 'QuotaExceededError'); all.set(n, v); } });
  const opened: string[] = [];
  const over = new Set<string>();
  const calls: [string, Record<string, unknown>][] = [];
  /** The last word of the machine about each entry. */
  const heard = new Map<string, unknown>();
  let rights = 1;
  /** What the database answers. A test puts its own answer here. */
  const database = {
    add_job: async (job: Job): Promise<unknown> => waitingJob(job),
    /** The machine writes an entry into the database before it says a word about it. A test that wants another answer puts it here. */
    read_job: async (id: string): Promise<unknown> => heard.get(id) ?? null,
  };
  /** Any other call of the database, by its name. */
  const others: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {};
  /** The next time the door is asked, this is its answer. */
  const gate: { door?: (shopId: string) => Promise<Response>; wake?: () => Promise<Response> } = {};
  const failure = (error: unknown) => ({ data: null, error: { code: '', ...(error as object) }, status: (error as { status?: number }).status });
  const rpc = async (name: string, args: Record<string, unknown>) => {
    if (name === 'open_guest_shop') {
      opened.push(crypto.randomUUID());
      return { data: { shopId: opened.at(-1), guestCredential: 'x'.repeat(24), endsAt: ends() }, error: null };
    }
    calls.push([name, args]);
    try {
      const data = name === 'add_job' ? await database.add_job(args.job as Job) : name === 'read_job' ? await database.read_job(args.job_id as string) : others[name] ? await others[name]!(args) : [];
      // Every job that the shop gives back names its shop, and the rights of the person who asks.
      const isJob = !!data && typeof data === 'object' && 'stateVersion' in data;
      if (isJob && name !== 'read_job' && !heard.has((data as JobInSnapshot).id)) heard.set((data as JobInSnapshot).id, data);
      return { data: isJob ? { shopId: args.shop_id, rightsVersion: rights, ...data } : data, error: null };
    } catch (error) { return failure(error); }
  };
  /** Every ring at the gate, with the job that it was for. */
  const rings: (string | undefined)[] = [];
  const request = async (url: string, init: RequestInit) => {
    if (cut && url.includes('/cut')) return cut(url, init);
    const { shopId, jobId } = JSON.parse(String(init.body)) as { shopId: string; jobId?: string };
    if (url.endsWith('/wake')) { rings.push(jobId); if (gate.wake) return gate.wake(); }
    if (gate.door && url.endsWith('/door')) return gate.door(shopId);
    if (over.has(shopId)) return new Response(null, { status: 410 });
    if (!url.endsWith('/door')) return Response.json({ state: 'starting' }, { status: 202 });
    if (computer) return Response.json({ source: 'aws', url: 'wss://machine.example/live', token: 'only-for-this-test', port: 8080, endsAt: ends(), sees: 'everything' });
    return Response.json({ source: 'practice', reason: 'full' }, { status: 503 });
  };
  /** The parts of a line that are not the real ones. */
  const stand = { addresses: { url: '', key: '', gate: 'https://gate.example' }, rpc, request };
  function open() {
    const session = openSession(() => store);
    const now = openNow(atRest(true, session.mine(), session.waiting().length));
    // Every entry of this browser is drawn, as in the open list. Only about those the shop is asked.
    const see = () => now.see('list', now.get().mine.map((m) => m.id));
    let drawn = '';
    now.subscribe(() => { const ids = now.get().mine.map((m) => m.id).join(); if (ids !== drawn) { drawn = ids; see(); } });
    see();
    const sockets: Socket[] = [];
    class Socket {
      onmessage: WebSocket['onmessage'] = null;
      onclose: WebSocket['onclose'] = null;
      onerror: WebSocket['onerror'] = null;
      close = vi.fn();
      send = vi.fn();
      constructor() { sockets.push(this); }
    }
    const waits: { ms: number; run: () => Promise<void> }[] = [];
    // Time stands still here until a test lets it go on.
    const began = Date.now();
    let gone = 0;
    const line = openLine({
      ...stand, session, now, form: customer, Socket, clock: clock ? { server: clock.now, ...clock } : { now: () => began + gone, server: () => began + gone, later(ms, run) { const one = { ms, run }; waits.push(one); return () => { if (waits.includes(one)) waits.splice(waits.indexOf(one), 1); }; } },
    });
    const is = (link: string) => vi.waitFor(() => expect(now.get().link).toBe(link));
    /** What the page does with a tap on Save. */
    const save = async (entry: Mine) => { session.remember(entry); session.wait(entry); now.set({ mine: session.mine() }); await line.send(entry); };
    const end = async () => { over.add(now.get().shopId!); line.again(); await is('ended'); };
    let seq = 0;
    /** The machine says something on the newest socket. */
    const hear = async (...events: Bare[]) => {
      await vi.waitFor(() => expect(sockets.at(-1)?.onmessage).toBeTruthy());
      const socket = sockets.at(-1)!;
      for (const event of events) if (event.t === 'snapshot') rights = Math.max(rights, event.rightsVersion);
      for (const event of events) for (const job of event.t === 'snapshot' ? event.jobs : event.t === 'job' ? [event] : []) heard.set(job.id, Object.fromEntries(Object.entries(job).filter(([key]) => key !== 't' && key !== 'headRev')));
      for (const event of events) socket.onmessage!.call(socket as unknown as WebSocket, new MessageEvent('message', { data: JSON.stringify({ ...event, shopId: now.get().shopId, fence: 2, seq: ++seq }) }));
      // The shop is asked about what was said, and its answer is there.
      await settle();
    };
    /** The next socket counts from one again. */
    /** A frame is lost on the way. */
    const skip = () => { seq++; };
    const newSocket = async () => { const n = sockets.length; seq = 0; line.again(); await vi.waitFor(() => expect(sockets.length).toBeGreaterThan(n)); };
    /** The time goes on until the page looks for what other tabs left. */
    const look = () => after(15000);
    /** The time goes on until that what waits for so long is due. */
    const after = async (ms: number) => { const at = waits.findIndex((w) => w.ms === ms); if (at < 0) throw Error(`Nothing waits for ${ms}: ${waits.map((w) => w.ms).join()}`); gone += ms; await waits.splice(at, 1)[0]!.run(); };
    return { look, after, session, now, line, is, save, end, hear, newSocket, skip, sockets };
  }
  const sentTo = () => calls.filter(([name]) => name === 'add_job').map(([, { job }]) => { const { id, shopId, kind } = job as Job; return { id, shopId, kind }; });
  return { gate, rings, open, opened, calls, sentTo, database, others, full, over, all, store, stand };
}

export const settle = async () => { for (let i = 0; i < 8; i++) await new Promise<void>((done) => { setImmediate(done); }); };

/** A clock that only goes when the test says so. */
export function timers() {
  let time = Date.parse('2027-01-04T09:00:00Z');
  const all = new Set<{ at: number; run: () => Promise<void> }>();
  return {
    now: () => time,
    later(ms: number, run: () => Promise<void>) { const one = { at: time + ms, run }; all.add(one); return () => { all.delete(one); }; },
    settle,
    /** The time goes on, and whatever is due happens in its order. */
    async pass(ms: number) {
      const end = time + ms;
      for (;;) {
        await settle();
        const next = [...all].filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        all.delete(next);
        time = Math.max(time, next.at);
        await next.run();
      }
      time = end;
    },
  };
}
type Timers = ReturnType<typeof timers>;

/** The number that the recorded screen gives to a new record. */
export const KEY = '901';
/** The entry of a new record, saved, with its receipt. */
export const savedJob = (entry: Pick<Mine, 'id' | 'send'>, rev = 8): JobInSnapshot => ({ id: entry.id, kind: 'add', state: 'saved', stateVersion: 4, receipt: { ...receiptFor(entry.id, entry.send), rev } });
/** The receipt of a change tells only of the boxes that somebody asked for, and of the record. */
export const ofChange = (whole: ReceiptView, send: object): ReceiptView => ({ ...whole, kind: 'edit', rowsAfter: whole.rowsBefore, fields: whole.fields.filter((f) => f.key in send || f.key === 'code') });
/** The record that an undo of that entry takes out. */
export const goneRow = { file: 'CVBCLIEN.DBF', rowNumber: 23, key: KEY, before: { code: KEY }, after: null, beforeBytes: null, afterBytes: null };
export const table = (jobs: JobInSnapshot[], headRev: number, eventNo = headRev): Bare => ({ t: 'snapshot', headRev, eventNo, rightsVersion: 1, power: 'on', paused: false, jobs });

/** All rows of the line to a shop, as this browser keeps them. */
export const rows = (shopId: string) => new Promise<string>((done) => {
  const ask = indexedDB.open(`1994:outbox:${shopId}`);
  ask.onsuccess = () => {
    const tx = ask.result.transaction(['line', 'ids', 'failed']);
    const all = ['line', 'ids', 'failed'].flatMap((s) => [tx.objectStore(s).getAll(), tx.objectStore(s).getAllKeys()]);
    tx.oncomplete = () => { ask.result.close(); done(JSON.stringify(all.map((r) => r.result))); };
  };
});
