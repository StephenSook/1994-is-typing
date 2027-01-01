// One browser of the random test: its storage, its network with all its faults, and its tabs. Each tab is the real session, line, outbox and phone.
import type { JobInSnapshot, ReceiptView } from '@1994/contract';
import { act, useMemo, useState, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import '../../src/phone/view/later';
import { openLine } from '../../src/app/line';
import { atRest, openNow, practising, type Line, type NowStore } from '../../src/app/now';
import { startPractice } from '../../src/app/startPractice';
import { customer, sccv } from '../../src/app/programs/sccv';
import { usePhone, type PhoneModel } from '../../src/app/usePhone';
import { openSession, outboxOf, type Mine, type Session, type Store } from '../../src/session';
import type { Said } from '../../src/words/use';
import { listIn } from '../map-store';
import type { Chance } from './chance';
import { LATER, no, Shop, type Typed, type Word } from './shop';

type Answer = { data: unknown; error: { code?: string } | null; status?: number };
const BROKEN: Answer = { data: null, error: { code: '' }, status: 0 };

export interface Tab {
  /** What the last door gave: true when this person may not see the old screen and not every box. */
  blind?: boolean;
  /** Every receipt that this tab was told of since then. Nothing else may be on its page. */
  told: Set<string>;
  dead: boolean; session: Session; now: NowStore; line: Line; phone: PhoneModel; root: Root;
  socket?: Wire;
  /** The language of this page. */
  speak(words: Said): void;
  /** The copy in this browser takes the place of the shop, or does not start. */
  practice(starts: boolean): void;
  leavePractice?: () => void;
  /** Entries that a shop did not find, with the newest version that was known then. Only a later answer may call one Saved. */
  doubts: Map<string, number>;
  /** For each entry the newest moment of the shop that this tab was told about. */
  heard: Map<string, number>;
}
class Wire {
  onmessage: WebSocket['onmessage'] = null;
  onclose: WebSocket['onclose'] = null;
  onerror: WebSocket['onerror'] = null;
  pipe: Word[] = [];
  seq = 0;
  open = true;
  /** It began with an old picture. The machine tells the newer one when it has caught up. */
  behind = false;
  constructor(readonly shop: Shop, private readonly slow: () => boolean, readonly blind: boolean) {}
  send(text: string) {
    if (!this.open || this.shop.over) return;
    const { t } = JSON.parse(text) as { t: string };
    // A picture that was already on its way comes instead of the new one, and the new one a little later.
    if (t === 'need_snapshot') { this.behind = this.slow(); this.pipe.push(this.behind ? this.shop.old.at(-1)! : this.shop.picture()); }
    if (t === 'need_full_screen') this.pipe.push(this.screen());
    // A page that hears nothing for too long takes the line for dead.
    if (t === 'here') this.pipe.push({ moment: this.shop.moment, about: [], event: { t: 'here' } });
  }
  close() { this.open = false; }
  /** A picture of the old screen. What stands on it does not matter here. */
  screen(): Word {
    const blank = btoa(' '.repeat(2000));
    return { moment: this.shop.moment, about: [], event: { t: 'screen', full: true, frame: this.seq + this.pipe.length + 1, rows: 25, cols: 80, cells: blank, colours: blank, cursor: [0, 0], table: 'cp437' } };
  }
}
/** Everything in a receipt that a person could read. */
export const saysOf = ({ jobId, rev, hidden, fields }: ReceiptView) => JSON.stringify([jobId, rev, hidden, fields.map(({ key, asked, shown, found }) => [key, asked, shown, found])]);
/** What goes to somebody who may not see every box: the same words without the address. A receipt that proves nothing stays as it is, so that it still proves nothing. */
const lessOf = (shop: Shop, blind: boolean) => function less<T>(job: T): T {
  const { id, receipt } = (job ?? {}) as Partial<JobInSnapshot>;
  return blind && receipt && receipt.kind !== 'undo' && shop.holds(id!, shop.moment) ? { ...job, receipt: { ...receipt, hidden: true, fields: receipt.fields.filter((f) => f.key !== 'address') } } : job;
};

/** The time of the story. The line keeps the clock of the computer otherwise, and then the time of day goes on while a story stands still. */
const clock = { now: () => Date.now(), later: (ms: number, run: () => Promise<void>) => { const t = setTimeout(() => void run(), ms); return () => clearTimeout(t); } };

/** Counts what happens, so the test knows when a browser has become quiet. */
let stirs = 0;
let write: (() => void) | undefined;
let noRoom = () => false;
/** Every write into the database of the browser goes through here once. */
export function watchDatabase() {
  const kept = { put: IDBObjectStore.prototype.put, add: IDBObjectStore.prototype.add, delete: IDBObjectStore.prototype.delete };
  const get = { getAll: IDBObjectStore.prototype.getAll, openCursor: IDBObjectStore.prototype.openCursor };
  for (const [name, own] of Object.entries(kept)) Object.defineProperty(IDBObjectStore.prototype, name, { configurable: true, writable: true, value(this: IDBObjectStore, ...args: never[]) {
    stirs++;
    const request = (own as (...all: never[]) => IDBRequest).apply(this, args);
    // A full browser says so only when the whole change is to be kept.
    if (name !== 'delete' && noRoom()) this.transaction.abort();
    write?.();
    return request;
  } });
  for (const [name, own] of Object.entries(get)) Object.defineProperty(IDBObjectStore.prototype, name, { configurable: true, writable: true, value(this: IDBObjectStore, ...args: never[]) { stirs++; return (own as (...all: never[]) => IDBRequest).apply(this, args); } });
  return () => { Object.assign(IDBObjectStore.prototype, kept, get); write = undefined; noRoom = () => false; };
}

export function browser(by: Chance, words: Said, { lasting = true } = {}) {
  const shops = new Map<string, Shop>();
  const kept = new Map<string, string>();
  const tabs: Tab[] = [];
  const late: { tab: Tab; run: () => void }[] = [];
  /** Each request that carried an entry out, and each clear word that a shop does not have it. */
  const out = new Map<string, 'went' | 'not there' | 'no, but it went before'>();
  const sends = new Map<string, number>();
  const happened = new Set<string>();
  /** The book that each preview was made from. */
  const heads = new Map<string, number>();
  const wrongs: string[] = [];
  /** Entries whose receipt came to this browser, and the ones that a page showed as Saved with a proof and nothing newer. */
  const receipted = new Set<string>();
  const proven = new Set<string>();
  /** Some lines are bad and some are good. */
  const bad = by.of([0.2, 1, 2]);
  const world = { full: false, blind: false, forgets: false, offline: false, faults: true, dying: 0, writes: 0, tellTabs: false, loseAnswers: false };

  const whole = (part: 'mine' | 'waiting') => JSON.parse(kept.get(`1994:${part}`) ?? '[]') as Mine[];
  /** What stands there in the old form and in the new one. */
  const both = (part: 'mine' | 'waiting') => { const own = listIn(kept, part); return [...whole(part).filter((e) => !own.some((o) => o.id === e.id)), ...own]; };
  const live = () => tabs.filter((tab) => !tab.dead);
  const tell = (shop: Shop, word: Word) => { for (const tab of live()) if (tab.socket?.open && tab.socket.shop === shop) tab.socket.pipe.push(word); };
  const newShop = () => { const shop = new Shop(by.uuid(), by, tell); shops.set(shop.id, shop); return shop; };

  function die(tab: Tab) { tab.dead = true; tab.line.close(); }
  /** A phone without power: every tab stops in the middle of what it does. */
  const wrote = () => { world.writes++; if (world.dying && --world.dying === 0) live().forEach(die); };
  write = wrote;
  noRoom = () => world.full;

  const storeOf = (tab: Tab): Store => ({
    ...(!lasting && { lasting: false }),
    getItem: (name) => (tab.dead ? null : kept.get(name) ?? null),
    key: (n) => (tab.dead ? null : [...kept.keys()][n] ?? null),
    get length() { return tab.dead ? 0 : kept.size; },
    removeItem: (name) => { if (tab.dead) return; stirs++; kept.delete(name); wrote(); },
    setItem(name, value) {
      if (tab.dead) throw Error('This page is gone');
      stirs++;
      if (world.full && (value.length > (kept.get(name)?.length ?? 0))) throw new DOMException('no room', 'QuotaExceededError');
      if (name.startsWith('1994:mine') && kept.get(name) !== value) world.tellTabs = true;
      kept.set(name, value);
      wrote();
    },
  });

  function ask(shop: Shop | undefined, name: string, args: Record<string, unknown>): unknown {
    const text = (key: string) => args[key] as string;
    if (name === 'open_guest_shop') return newShop().ticket;
    if (!shop) throw no('NO_SHOP');
    if (args.shop_id !== shop.id) throw Error(`${name} without its shop`);
    switch (name) {
      case 'add_job': return shop.add(args.job as Typed);
      case 'read_job': return shop.read(text('job_id'));
      case 'find_records': return shop.find(text('query'));
      case 'keep_mine': return shop.keepMine(text('request_id'), text('job_id'), args.row_version as number);
      case 'preview_undo': return shop.preview(text('target_job_id'), args.expected_head as number);
      case 'request_undo': return shop.undo(text('request_id'), text('preview_id'));
      default: throw Error(`Not in this test: ${name}`);
    }
  }

  function open(): Tab {
    const tab = { dead: false, heard: new Map(), doubts: new Map(), told: new Set() } as unknown as Tab;
    const session = openSession(() => storeOf(tab), Date.now, by.uuid);
    if (session.sample() === null) session.keepSample('none');
    const now = openNow(atRest(true, session.mine(), session.toGo()));

    const rpc = (name: string, args: Record<string, unknown>) => new Promise<Answer>((done) => {
      stirs++;
      // The key of a shop says which one is asked.
      const own = shops.get(args.guest_credential as string);
      const id = name === 'add_job' ? (args.job as Typed).id : (args.request_id ?? args.job_id) as string | undefined;
      const goes = name === 'add_job' || name === 'keep_mine' || name === 'request_undo';
      if (tab.dead) return done(BROKEN);
      if (goes && out.get(id!) === 'went') wrongs.push(`C: ${name} went out again before anybody asked about ${id}`);
      if (goes) { out.set(id!, 'went'); sends.set(id!, (sends.get(id!) ?? 0) + 1); }
      const run = (): Answer => { try { const data = ask(own, name, args); return { data: own && !Array.isArray(data) ? lessOf(own, world.blind)(data) : data, error: null }; } catch (error) { return { data: null, error: error as { code: string }, status: (error as { status?: number }).status ?? 500 }; } };
      const doubt = tab.doubts.get(id!);
      if (name === 'request_undo' && now.get().page?.headRev !== heads.get(args.preview_id as string)) wrongs.push(`H: a yes to a preview of an older book went out for ${id}`);
      const may = !!tab.blind;
      const give = (answer: Answer, moment = own?.moment ?? 0) => {
        stirs++;
        if (tab.dead) return done(BROKEN);
        if (name === 'preview_undo' && answer.data) { const { previewId, expectedHead } = answer.data as { previewId: string; expectedHead: number }; heads.set(previewId, expectedHead); }
        // An answer to a question from before the doubt does not end it.
        if (!answer.error && answer.data && id && tab.doubts.get(id) === doubt) tab.doubts.delete(id);
        const said = answer.data as { id?: string; receipt?: ReceiptView } | null;
        if (said?.receipt) { receipted.add(said.receipt.jobId); if (may === !!tab.blind) tab.told.add(saysOf(said.receipt)); }
        if (!answer.error && said?.id) tab.heard.set(said.id, Math.max(moment, tab.heard.get(said.id) ?? 0));
        if (name === 'read_job' && !answer.error && answer.data === null) out.set(id!, 'not there');
        // A no to a later send says nothing about the one before.
        if (goes && answer.error?.code) { const before = name === 'add_job' && sends.get(id!)! > 1; if (before) happened.add('a no after an earlier send'); out.set(id!, before ? 'no, but it went before' : 'not there'); }
        done(answer);
      };
      if (world.offline) return give(BROKEN);
      // A shop that does not find what it has. The page must not make "not typed in" of it, when anybody had named the entry before.
      const named = session.mine().find((e) => e.id === id);
      const { page, answers, heard } = now.get();
      const known = Math.max(0, page?.jobs.get(id!)?.stateVersion ?? 0, page?.omitted.get(id!) ?? 0, answers.get(id!)?.stateVersion ?? 0, heard?.get(id!) ?? 0);
      if (name === 'read_job' && own?.jobs.has(id!) && named?.taken && named.of === undefined && (world.forgets || (world.faults && by.luck(6)))) {
        happened.add('a shop that did not find it');
        proven.delete(id!); tab.doubts.set(id!, Math.max(known, tab.doubts.get(id!) ?? 0));
        stirs++;
        return done({ data: null, error: null });
      }
      const how = world.loseAnswers && goes ? 'answerLost' : world.faults ? by.pick({ good: 60 / bad, lost: 8, answerLost: 9, late: 6, held: 5, strange: 1, no: goes ? (sends.get(id!)! > 1 ? 8 : 1) : 0 }) : 'good';
      if (how === 'lost') return give(BROKEN);
      if (how === 'answerLost') { run(); return give(BROKEN); }
      if (how === 'strange') { run(); return give({ data: null, error: { code: '' }, status: 200 }); }
      if (how === 'no') return give({ data: null, error: { code: 'P0001' }, status: 400 });
      // The request itself is slow, or the shop answered at once and that answer is slow.
      if (how === 'held') return void late.push({ tab, run: () => { const answer = run(); give(answer); } });
      const answer = run();
      const moment = own?.moment;
      if (how === 'late') return void late.push({ tab, run: () => give(answer, moment) });
      give(answer, moment);
    });

    const request = async (url: string, init: RequestInit) => {
      stirs++;
      const { shopId } = JSON.parse(String(init.body)) as { shopId: string };
      if (tab.dead || world.offline || (world.faults && by.luck(8 * bad))) throw new TypeError('Failed to fetch');
      if (shops.get(shopId)!.over) return new Response(null, { status: 410 });
      if (!url.endsWith('/door')) return Response.json({ state: 'starting' }, { status: 202 });
      // Before its first door a page takes it that the person may see everything.
      if (!!tab.blind !== world.blind) tab.told.clear();
      tab.blind = world.blind;
      return Response.json({ source: 'aws', url: 'wss://machine.example/live', token: 'only-for-this-test', port: 8080, endsAt: LATER, sees: world.blind ? 'no_screen' : 'everything' });
    };
    class Socket extends Wire {
      constructor() {
        const shop = shops.get(now.get().shopId!)!;
        super(shop, () => world.faults && !!shop.old.length && by.luck(20), !!tab.blind);
        stirs++;
        if (tab.dead) return;
        tab.socket = this;
        // A machine that is behind can still say something old first.
        this.behind = world.faults && !!shop.old.length && by.luck(20);
        this.pipe.push(this.behind ? by.of(shop.old) : shop.picture());
        // A machine that sends it to somebody who may not see it makes a mistake, and the page must not show it.
        if (!this.blind || by.luck(30)) this.pipe.push(this.screen());
      }
    }
    Object.assign(tab, { session, now });
    // As the page does it: a line that was left can still get an answer, and must not write into the one after it.
    let stop: () => void = () => undefined;
    const own = (): NowStore => { let left = false; stop = () => { left = true; }; return { ...now, set: (change) => { if (!left) now.set(change); } }; };
    const cloud = async () => { stop(); tab.line = openLine({ addresses: { url: '', key: '', gate: 'https://gate.example' }, session, now: own(), form: customer, rpc, request, Socket, clock }); };
    void cloud();
    const line = async () => { if (tab.dead) throw Error('This page is gone'); return tab.line; };
    const nothing = async () => undefined;
    tab.practice = (starts) => startPractice({
      now, session, newBook: false, cloud, leave() { stop(); tab.line.close(); if (tab.socket) tab.socket.open = false; },
      async open(how, who) { tab.line = await how({ session: who, now: own(), form: customer, onError: nothing }); },
      async practise({ session: book, now: page, onGone }) {
        if (!starts) throw Error('The file did not come');
        tab.leavePractice = () => onGone(Error('The book is gone'));
        page.set({ practice: 'open', link: 'open', shop: true, shopId: 'practice' });
        const no = () => Promise.reject(Error('The practice copy cannot do this'));
        return { async send(entry) { book.sent(entry.id); book.mark(entry.id, { taken: true, shopId: 'practice' }); page.set({ mine: book.mine() }); }, close: nothing, look: nothing, again: nothing, giveKeyboard: nothing, press: nothing, read: async () => true, ask: no, cut: no, takeKeyboard: no, find: no, previewUndo: no, undo: no, restore: no, keepMine: no };
      },
    });
    function Phone() {
      const said = useSyncExternalStore(now.subscribe, now.get);
      const [spoken, speak] = useState(words);
      tab.speak = speak;
      const inBrowser = practising(said);
      const book = useMemo(() => (inBrowser ? session.practice() : session), [inBrowser]);
      tab.phone = usePhone({ store: now, now: said, session: book, line, practise: () => undefined, form: customer, program: sccv, words: spoken, forgotten: false, forget: nothing, unsent: () => session.unsent() });
      return null;
    }
    tab.root = createRoot(document.createElement('div'));
    act(() => tab.root.render(<Phone />));
    tabs.push(tab);
    return tab;
  }

  /** Until nothing moves any more without the time or the network. */
  async function quiet() {
    await act(async () => {
      for (let still = 0, all = 0; still < 7; still++) {
        if (++all > 3000) throw Error('This page never becomes quiet');
        const before = stirs;
        await new Promise<void>((done) => { setImmediate(done); });
        if (before !== stirs) still = -1;
        if (world.tellTabs) { world.tellTabs = false; still = -1; window.dispatchEvent(new StorageEvent('storage', { key: '1994:mine:any' })); }
      }
    });
    for (const tab of tabs.splice(0)) if (tab.dead) act(() => tab.root.unmount()); else tabs.push(tab);
  }

  /** The machine's words arrive, one after the other. One that is lost leaves a gap in the numbers. */
  function hear(tab: Tab, most = Infinity) {
    const wire = tab.socket;
    for (let n = 0; n < most && !tab.dead && wire?.open && wire.pipe.length; n++) {
      const { moment, about, event: whole } = wire.pipe.shift()!;
      const less = lessOf(wire.shop, wire.blind);
      const event = less(whole.jobs ? { ...whole, jobs: (whole.jobs as JobInSnapshot[]).map(less) } : whole);
      for (const { receipt } of [event as unknown as JobInSnapshot, ...(event.jobs as JobInSnapshot[] | undefined) ?? []]) if (receipt) { receipted.add(receipt.jobId); tab.told.add(saysOf(receipt)); }
      stirs++;
      wire.seq++;
      if (world.faults && by.luck(5)) continue;
      const ids = about === 'all' ? [...wire.shop.jobs.keys()] : about;
      for (const id of ids) tab.heard.set(id, Math.max(moment, tab.heard.get(id) ?? 0));
      wire.onmessage?.call(wire as unknown as WebSocket, new MessageEvent('message', { data: JSON.stringify({ ...event, shopId: wire.shop.id, fence: 2, seq: wire.seq }) }));
    }
  }

  return {
    world, receipted, proven, shops, tabs, kept, late, out, happened, wrongs, live, open, quiet, hear, newShop, die,
    drop(tab: Tab) { const wire = tab.socket; if (wire?.open) { wire.open = false; wire.onclose?.call(wire as unknown as WebSocket, new CloseEvent('close')); } },
    /** Every entry that is in a line to a shop, as text. Only the number of one that was sent stays there, without its words. */
    async lines(): Promise<string[]> {
      const rows: string[] = [];
      for (const shop of shops.keys()) {
        if (!(await indexedDB.databases()).some((d) => d.name === outboxOf(shop))) continue;
        await new Promise<void>((done, fail) => {
          const ask = indexedDB.open(outboxOf(shop));
          ask.onerror = () => fail(ask.error);
          ask.onsuccess = () => {
            const tx = ask.result.transaction(['line', 'failed']);
            const all = ['line', 'failed'].map((name) => tx.objectStore(name).getAll());
            tx.oncomplete = () => { ask.result.close(); rows.push(...all.flatMap((r) => (r.result as unknown[]).map((row) => JSON.stringify(row)))); done(); };
          };
        });
      }
      return rows;
    },
    /** What this browser has written down, also when no page is open. */
    written: () => both('mine').reverse(),
    waits: () => both('waiting'),
    /** A tab that still has the page of yesterday keeps its lists whole, and knows nothing of shops of other people. */
    yesterday(entry: Mine) {
      if (!lasting || world.full) return false;
      for (const part of ['mine', 'waiting'] as const) kept.set(`1994:${part}`, JSON.stringify(part === 'mine' ? [entry, ...whole(part)] : [...whole(part), entry]));
      world.tellTabs = true;
      return true;
    },
  };
}
export type Browser = ReturnType<typeof browser>;
