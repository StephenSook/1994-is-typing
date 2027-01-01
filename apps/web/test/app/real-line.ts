// The real line of the page, with a stand-in for the database, the door and the socket.
import type { JobInSnapshot, JobKind, LiveEvent } from '@1994/contract';
import { expect, vi } from 'vitest';
import { openLine } from '../../src/app/line';
import { atRest, openNow } from '../../src/app/now';
import { customer } from '../../src/app/programs/sccv';
import { openSession, type Mine, type Store } from '../../src/session';

export const LATER = '2099-01-01T00:00:00Z';
type Bare = LiveEvent extends infer E ? (E extends unknown ? Omit<E, 'shopId' | 'fence' | 'seq'> : never) : never;
type Job = { id: string; kind: JobKind; shopId: string };

export const waitingJob = (job: Pick<Job, 'id' | 'kind'>): JobInSnapshot => ({ id: job.id, kind: job.kind, state: 'waiting', stateVersion: 1, queuePosition: 0 });

/** One browser with the real line. Every guest shop that it asks for is a new one, and the test can end a shop. `computer`: the door gives one, so the test can speak as the machine. */
export function phone({ computer = false } = {}) {
  const all = new Map<string, string>();
  /** What this browser refuses to write. */
  const full = { of: (_name: string) => false };
  const store: Store = {
    getItem: (n) => all.get(n) ?? null, removeItem: (n) => void all.delete(n),
    setItem: (n, v) => { if (full.of(n)) throw new DOMException('no room', 'QuotaExceededError'); all.set(n, v); },
  };
  const opened: string[] = [];
  const over = new Set<string>();
  const calls: [string, Record<string, unknown>][] = [];
  /** What the database answers. A test puts its own answer here. */
  const database = {
    add_job: async (job: Job): Promise<unknown> => waitingJob(job),
    read_job: async (_id: string): Promise<unknown> => null,
  };
  /** Any other call of the database, by its name. */
  const others: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {};
  /** The next time the door is asked, this is its answer. */
  const gate: { door?: () => Promise<Response> } = {};
  const failure = (error: unknown) => ({ data: null, error: { code: '', ...(error as object) }, status: (error as { status?: number }).status });
  const rpc = async (name: string, args: Record<string, unknown>) => {
    if (name === 'open_guest_shop') {
      opened.push(crypto.randomUUID());
      return { data: { shopId: opened.at(-1), guestCredential: 'x'.repeat(24), endsAt: LATER }, error: null };
    }
    calls.push([name, args]);
    try {
      const data = name === 'add_job' ? await database.add_job(args.job as Job) : name === 'read_job' ? await database.read_job(args.job_id as string) : others[name] ? await others[name]!(args) : [];
      // Every job that the shop gives back names its shop, and the rights of the person who asks.
      const isJob = !!data && typeof data === 'object' && 'stateVersion' in data;
      return { data: isJob ? { shopId: args.shop_id, rightsVersion: 1, ...data } : data, error: null };
    } catch (error) { return failure(error); }
  };
  const request = async (url: string, init: RequestInit) => {
    const { shopId } = JSON.parse(String(init.body)) as { shopId: string };
    if (gate.door && url.endsWith('/door')) return gate.door();
    if (over.has(shopId)) return new Response(null, { status: 410 });
    if (!url.endsWith('/door')) return Response.json({ state: 'starting' }, { status: 202 });
    if (computer) return Response.json({ source: 'aws', url: 'wss://machine.example/live', token: 'only-for-this-test', port: 8080, endsAt: LATER, sees: 'everything' });
    return Response.json({ source: 'practice', reason: 'full' }, { status: 503 });
  };
  function open() {
    const session = openSession(() => store);
    const now = openNow(atRest(true, session.mine(), session.waiting().length));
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
    const line = openLine({
      addresses: { url: '', key: '', gate: 'https://gate.example' }, session, now, form: customer,
      rpc, request, Socket, clock: { now: Date.now, later(ms, run) { const one = { ms, run }; waits.push(one); return () => { if (waits.includes(one)) waits.splice(waits.indexOf(one), 1); }; } },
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
      for (const event of events) socket.onmessage!.call(socket as unknown as WebSocket, new MessageEvent('message', { data: JSON.stringify({ ...event, shopId: now.get().shopId, fence: 2, seq: ++seq }) }));
    };
    /** The next socket counts from one again. */
    const newSocket = async () => { const n = sockets.length; seq = 0; line.again(); await vi.waitFor(() => expect(sockets.length).toBeGreaterThan(n)); };
    /** The time goes on until the page looks for what other tabs left. */
    const look = async () => { await waits.splice(waits.findIndex((w) => w.ms === 15000), 1)[0]!.run(); };
    return { look, session, now, line, is, save, end, hear, newSocket };
  }
  const sentTo = () => calls.filter(([name]) => name === 'add_job').map(([, { job }]) => { const { id, shopId, kind } = job as Job; return { id, shopId, kind }; });
  return { gate, open, opened, calls, sentTo, database, others, full, over, all };
}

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
