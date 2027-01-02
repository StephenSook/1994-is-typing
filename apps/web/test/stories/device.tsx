// One browser that plays the shared stories: the real session, line, outbox and phone. The database, the door and the machine say what the story says.
import type { JobInSnapshot, Vals, UndoPreview } from '@1994/contract';
import { act, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { vi } from 'vitest';
// As on the page: this is there before anybody can take up old words.
import '../../src/phone/view/later';
import { openLine } from '../../src/app/line';
import { atRest, openNow, type Line, type NowStore } from '../../src/app/now';
import { customer, sccv } from '../../src/app/programs/sccv';
import { usePhone, type PhoneModel } from '../../src/app/usePhone';
import { openSession, type Session, type Store } from '../../src/session';
import type { Said } from '../../src/words/use';

const LATER = '2099-01-01T00:00:00Z';
export type Hears = { answer: string; code?: string; status?: number; details?: string; job?: JobInSnapshot; records?: unknown[] };
type Answer = { data: unknown; error: { code?: string; details?: string } | null; status?: number };
interface Asked { name: string; id: string; shopId: unknown; done: (answer: Answer) => void }
interface Tab { dead: boolean; session: Session; now: NowStore; line: Line; phone: PhoneModel; root: Root; socket?: Wire }
interface Wire { onmessage: WebSocket['onmessage']; onclose: WebSocket['onclose']; onerror: WebSocket['onerror']; open: boolean; send(text: string): void; close(): void }

function answerOf(hears: Hears, shopId: unknown): Answer {
  const { answer, code, status, details, job } = hears;
  switch (answer) {
    case 'none': return { data: null, error: { code: '' }, status: 0 };
    case 'unclear': return { data: {}, error: null };
    case 'refused': return { data: null, error: { code, details }, status };
    case 'null': return { data: null, error: null };
    case 'job': return { data: { shopId, rightsVersion: 1, ...job }, error: null };
    case 'records': return { data: hears.records, error: null };
    default: throw Error(`An answer that this runner does not know: ${answer}`);
  }
}

/** `id:asked` in an answer is the number that this question asks about. */
const about = (hears: Hears, id: string) => JSON.parse(JSON.stringify(hears).replaceAll('id:asked', id)) as Hears;

export function device(words: Said) {
  const kept = new Map<string, string>();
  const over = new Set<string>();
  const waits: Asked[] = [];
  /** Questions about a number whose answers the story holds back, the oldest first. */
  const away: Asked[] = [];
  /** Entries that went out and whose answers the story holds back. */
  const going: Asked[] = [];
  /** Every body that went out, the oldest first. */
  const sent: { id: string; values: Vals }[] = [];
  /** What each question about a number hears, until the machine or the shop says something newer. */
  let standing: Hears | undefined;
  let answered = 0;
  /** How often the page opened a live line. */
  let lines = 0;
  /** All of them, the oldest first. */
  const sockets: Wire[] = [];
  /** When the page asked about a number, the oldest question first. */
  const asked: number[] = [];
  /** Questions of which nobody has heard anything yet, and the most of them at one time. A question ends after 25 seconds. */
  const open25 = new Set<object>();
  let atOnce = 0;
  /** How many records the last search of the person shows. */
  let found: number | undefined;
  let tab!: Tab;
  const ticket = () => { const shopId = crypto.randomUUID(); return { shopId, guestCredential: shopId, endsAt: LATER }; };

  function open() {
    const own = { dead: false } as Tab;
    const store: Store = {
      getItem: (n) => (own.dead ? null : kept.get(n) ?? null), removeItem: (n) => { if (!own.dead) kept.delete(n); },
      key: (n) => (own.dead ? null : [...kept.keys()][n] ?? null), get length() { return own.dead ? 0 : kept.size; },
      setItem: (n, v) => { if (own.dead) throw Error('This page is gone'); kept.set(n, v); },
    };
    const session = openSession(() => store);
    if (session.sample() === null) { session.keepSample('none'); session.keepShop(ticket()); }
    const now = openNow(atRest(true, session.mine(), session.toGo()));
    const rpc = (name: string, args: Record<string, unknown>) => new Promise<Answer>((done) => {
      const give = (answer: Answer) => { if (!own.dead) done(answer); };
      if (name === 'open_guest_shop') return give({ data: ticket(), error: null });
      if (name === 'add_job') {
        const { id, values } = args.job as { id: string; values: Vals };
        sent.push({ id, values });
        waits.push({ name, id, shopId: args.shop_id, done: give });
      } else if (name === 'read_job') {
        asked.push(Date.now());
        const own25 = {};
        open25.add(own25);
        atOnce = Math.max(atOnce, open25.size);
        setTimeout(() => open25.delete(own25), 25_000);
        const one: Asked = { name, id: args.job_id as string, shopId: args.shop_id, done: (answer) => { open25.delete(own25); give(answer); } };
        if (standing) { answered++; one.done(answerOf(about(standing, one.id), one.shopId)); } else waits.push(one);
      } else if (name === 'preview_undo') {
        waits.push({ name, id: args.target_job_id as string, shopId: args.shop_id, done: give });
      } else if (name === 'request_undo') {
        waits.push({ name, id: args.request_id as string, shopId: args.shop_id, done: give });
      } else if (name === 'find_records') waits.push({ name, id: '', shopId: args.shop_id, done: give });
      else throw Error(`Not in these stories: ${name}`);
    });
    const request = async (url: string, init: RequestInit) => {
      const { shopId } = JSON.parse(String(init.body)) as { shopId: string };
      if (over.has(shopId)) return new Response(null, { status: 410 });
      if (!url.endsWith('/door')) return Response.json({ state: 'starting' }, { status: 202 });
      return Response.json({ source: 'aws', url: 'wss://machine.example/live', token: 'only-for-this-test', port: 8080, endsAt: LATER, sees: 'everything' });
    };
    class Socket implements Wire {
      onmessage: Wire['onmessage'] = null;
      onclose: Wire['onclose'] = null;
      onerror: Wire['onerror'] = null;
      open = true;
      constructor() { own.socket = this; sockets.push(this); lines++; }
      send() { /* The machine answers only what the story says. */ }
      close() { this.open = false; }
    }
    const clock = { now: Date.now, later: (ms: number, run: () => Promise<void>) => { const t = setTimeout(() => void run(), ms); return () => clearTimeout(t); } };
    const line = openLine({ addresses: { url: '', key: '', gate: 'https://gate.example' }, session, now, form: customer, rpc, request, Socket, clock });
    Object.assign(own, { session, now, line });
    function Phone() {
      const said = useSyncExternalStore(now.subscribe, now.get);
      own.phone = usePhone({ store: now, now: said, session, line: async () => line, practise: () => undefined, form: customer, program: sccv, words, forgotten: false, forget: async () => undefined, entries: () => session.entries() });
      return null;
    }
    own.root = createRoot(document.createElement('div'));
    act(() => own.root.render(<Phone />));
    tab = own;
  }
  function close() {
    tab.dead = true;
    tab.line.close();
    act(() => tab.root.unmount());
    // The answers of what it had asked reach nobody.
    waits.length = 0;
    away.length = 0;
    open25.clear();
    going.length = 0;
  }

  const quiet = () => act(async () => { for (let n = 0; n < 40; n++) await new Promise<void>((done) => { setImmediate(done); }); });
  const does = async (run: () => unknown) => { await act(async () => { await run(); }); await quiet(); };
  /** Lets the time go on until something is so. */
  async function until(what: string, is: () => boolean) {
    for (let n = 0; n < 150; n++) {
      await quiet();
      if (is()) return;
      await act(async () => { vi.advanceTimersByTime(1000); });
    }
    throw Error(`This never happened: ${what}`);
  }

  return {
    get tab() { return tab; }, get lines() { return lines; }, get asked() { return asked; }, get atOnce() { return atOnce; }, get found() { return found; }, kept, sent, open, close, does, quiet,
    async send(hears: Hears) { await this.sendStarts(); await this.sendEnds(hears); },
    /** The entry goes out, and the answer is on its way. */
    async sendStarts() {
      await until('the client sends', () => waits.some((w) => w.name === 'add_job'));
      standing = undefined;
      going.push(...waits.splice(waits.findIndex((w) => w.name === 'add_job'), 1));
    },
    async sendEnds(hears: Hears) {
      const one = going.shift();
      if (!one) throw Error('No entry is on its way');
      await does(() => one.done(answerOf(hears, one.shopId)));
    },
    async read(hears: Hears) {
      const before = answered;
      standing = hears;
      await until('the client asks about the number', () => {
        for (const w of waits.splice(0)) if (w.name === 'read_job') { answered++; w.done(answerOf(about(hears, w.id), w.shopId)); } else waits.push(w);
        return answered > before;
      });
      await quiet();
    },
    /** The client asks, and the answer is on its way. */
    async readStarts() {
      standing = undefined;
      await until('the client asks about the number', () => waits.some((w) => w.name === 'read_job'));
      away.push(...waits.splice(waits.findIndex((w) => w.name === 'read_job'), 1));
    },
    async readEnds(hears: Hears, question = 1) {
      const [one] = away.splice(question - 1, 1);
      if (!one) throw Error('No question is on its way');
      await does(() => one.done(answerOf(hears, one.shopId)));
    },
    /** The person takes an entry back, and the first call for that gets its answer. */
    async undo(id: string, hears: Hears) {
      await does(() => { void Promise.resolve(tab.phone.previewUndo(id)).catch(() => undefined); });
      await until('the page asks for the preview', () => waits.some((w) => w.name === 'preview_undo'));
      const [one] = waits.splice(waits.findIndex((w) => w.name === 'preview_undo'), 1);
      await does(() => one!.done(answerOf(hears, one!.shopId)));
    },
    /** The person read the preview and says yes, and the shop answers. Gives the number of the undo. */
    async yes(preview: UndoPreview, hears: Hears) {
      await does(() => { void Promise.resolve(tab.phone.undo(preview)).catch(() => undefined); });
      await until('the page asks for the undo', () => waits.some((w) => w.name === 'request_undo'));
      const [one] = waits.splice(waits.findIndex((w) => w.name === 'request_undo'), 1);
      await does(() => one!.done(answerOf(about(hears, one!.id), one!.shopId)));
      return one!.id;
    },
    /** The person looks for a record, and the answer is on its way. */
    async findStarts() {
      await does(() => { void tab.line.find(customer.id, 'ANN').then((rows) => { found = rows.length; }, () => { found = 0; }); });
      await until('the page looks for the record', () => waits.some((w) => w.name === 'find_records'));
    },
    async findEnds(hears: Hears) {
      const [one] = waits.splice(waits.findIndex((w) => w.name === 'find_records'), 1);
      if (!one) throw Error('No search is on its way');
      await does(() => one.done(answerOf(hears, one.shopId)));
    },
    async machine(event: object, other: boolean, number?: number) { await this.noise(JSON.stringify({ ...event, shopId: other ? crypto.randomUUID() : tab.now.get().shopId, fence: 2 }), number); },
    /** Whatever the machine sends. The contract can refuse it, and the page gets it all the same. */
    async noise(data: string, number?: number) {
      standing = undefined;
      if (number) await until(`live line ${number} is there`, () => sockets.length >= number);
      // What an older line still brings reaches whatever the page left on it. That can be nothing.
      const older = number && number < sockets.length ? sockets[number - 1] : undefined;
      if (!older) await until('the live line is open', () => !!tab.socket?.open && !!tab.socket.onmessage);
      const from = older ?? tab.socket!;
      await does(() => from.onmessage?.call(from as unknown as WebSocket, new MessageEvent('message', { data })));
    },
    /** The line ends, and the door still knows the shop. */
    async breaks() {
      await until('the live line is open', () => !!tab.socket?.open && !!tab.socket.onclose);
      const from = tab.socket!;
      from.open = false;
      await does(() => from.onclose!.call(from as unknown as WebSocket, new CloseEvent('close')));
    },
    /** The time goes on, and nothing else happens. */
    async wait(seconds: number) {
      for (let n = 0; n < seconds; n++) { await act(async () => { vi.advanceTimersByTime(1000); }); await quiet(); }
    },
    async end() {
      over.add(tab.now.get().shopId!);
      await until('the live line is open', () => !!tab.socket?.open && !!tab.socket.onclose);
      await does(() => tab.socket!.onclose!.call(tab.socket as unknown as WebSocket, new CloseEvent('close')));
      await until('the page knows that the shop is over', () => tab.now.get().link === 'ended');
    },
    async join() {
      if (!tab.session.join(ticket())) throw Error('The invitation was not taken');
      close();
      open();
      await quiet();
    },
    async online(on: boolean) {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: on });
      await does(() => { window.dispatchEvent(new Event(on ? 'online' : 'offline')); });
    },
  };
}
