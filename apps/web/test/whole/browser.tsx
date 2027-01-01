// One browser of the random test: its storage, its network with all its faults, and its tabs. Each tab is the real session, line, outbox and phone.
import type { JobAnswer, JobInSnapshot, ReceiptView } from '@1994/contract';
import { act, useMemo, useState, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import '../../src/phone/view/later';
import { openLine } from '../../src/app/line';
import { atRest, jobOf, openNow, practising, savedBy, versionOf, type Line, type NowStore } from '../../src/app/now';
import { oneTab, type OneTab } from '../../src/app/oneTab';
import { customer, sccv } from '../../src/app/programs/sccv';
import { useLine, type Connect, type Practise } from '../../src/app/useLine';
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
  /** Every receipt that this tab was told of since then, and the newest rights that it was told under. Nothing else may be on its page. */
  told: Map<string, number>;
  /** Entries of which a picture said two things under one version, and that version. */
  torn: Map<string, number>;
  /** Says whether this tab is the one that works. */
  one: OneTab;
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
  /** The highest version of each entry that a picture, a message or an answer in time named to this tab. */
  named: Map<string, number>;
  /** The same for the answers that came late. They are no proof. */
  hinted: Map<string, number>;
  /** How many answers about each entry counted here, and how many of them before the last time that something was lost. */
  counted: Map<string, number>;
  /** Told by the machine, because the page is what is tested here. Nothing: no loss since the last picture that the page took. */
  atLoss?: Map<string, number>;
  /** When somebody said last that this person may see the values of the shop, how many times the shop said no, and the line that was open at the last no. */
  sure: number;
  noes: number;
  refused?: Wire;
  /** How many receipts of each entry this tab was told, and how many of them when the page began to doubt it. */
  news: Map<string, number>;
  doubted: Map<string, number>;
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
  /** Something of it was lost, and the page has not seen the gap yet. And: the page has heard something on this line. */
  missed = false;
  heard = false;
  constructor(readonly shop: Shop, private readonly slow: () => boolean, readonly blind: boolean, readonly rights: number) {}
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
/** Everything in a receipt that a person could read. The order of the boxes says nothing. */
export const saysOf = ({ jobId, rev, hidden, fields }: ReceiptView) => JSON.stringify([jobId, rev, hidden, fields.map(({ key, asked, shown, found }) => JSON.stringify([key, asked, shown, found])).sort()]);
/** After something was lost only an answer to a later question, or the next picture, is a proof. */
export function lossOf({ now: { get }, atLoss, counted }: Tab): string[] {
  const now = get();
  return atLoss && now.working && !practising(now) ? now.mine.filter(({ id }) => savedBy(now, jobOf(now, id)) && (counted.get(id) ?? 0) <= (atLoss.get(id) ?? 0)).map(({ id }) => `A: saved, something was lost, and nobody was asked since then: ${id}`) : [];
}
/** What goes to somebody who may not see every box: the same words without the address. A receipt that proves nothing stays as it is, so that it still proves nothing. */
const lessOf = (shop: Shop, blind: boolean, moment = shop.moment) => function less<T>(job: T): T {
  const { id, receipt } = (job ?? {}) as Partial<JobInSnapshot>;
  return blind && receipt && receipt.kind !== 'undo' && shop.holds(id!, moment) ? { ...job, receipt: { ...receipt, hidden: ['address'], ...(receipt.kind === 'edit' && { restricted: true as const }), fields: receipt.fields.filter((f) => f.key !== 'address') } } : job;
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
  const late: { tab: Tab; name: string; run: () => void }[] = [];
  /** Each request that carried an entry out, and each clear word that a shop does not have it. */
  const out = new Map<string, 'went' | 'not there' | 'no, but it went before'>();
  const sends = new Map<string, number>();
  /** The shop itself said that it has no such number. A request that was slower than that answer can still arrive. */
  const denied = new Set<string>();
  const happened = new Set<string>();
  /** The book that each preview was made from. */
  const heads = new Map<string, number>();
  const wrongs: string[] = [];
  /** Entries whose receipt came to this browser, and the ones that a page showed as Saved with a proof and nothing newer. */
  const receipted = new Set<string>();
  const proven = new Set<string>();
  /** Entries of which two things came under one version. Until which version nobody has to be able to tell. */
  const unclear = new Map<string, number>();
  /** Entries of which something came that nobody could read. Until a good word comes nobody has to be able to tell, and in the end somebody can. */
  const hurt = new Set<string>();
  /** Some lines are bad and some are good. */
  const bad = by.of([0.2, 1, 2]);
  /** Some browsers have no locks for their tabs. */
  const withLocks = !by.luck(15);
  /** Who has the lock, as the documentation of Web Locks says it: a steal ends the promise of the one before, and its code goes on. */
  let held: { tab: Tab; stolen: (why: unknown) => void } | undefined;
  let worker: Tab | undefined;
  const WORKS = '1994:works';
  const world = { moves: 0, wasFull: false, full: false, blind: false, rights: 1, forgets: false, offline: false, faults: true, dying: 0, writes: 0, tellTabs: false, loseAnswers: false };

  const live = () => tabs.filter((tab) => !tab.dead);
  const tell = (shop: Shop, word: Word) => { for (const tab of live()) if (tab.socket?.open && tab.socket.shop === shop) tab.socket.pipe.push(word); };
  const newShop = () => { const shop = new Shop(by.uuid(), by, tell); shops.set(shop.id, shop); return shop; };

  // What it doubted can stand in the storage a little later, and the next tab reads it there.
  function die(tab: Tab) { tab.dead = true; for (const id of tab.doubts.keys()) hurt.add(id); tab.line?.close(); if (held?.tab === tab) held = undefined; if (worker === tab) worker = undefined; }
  const locksOf = (tab: Tab) => ({
    async request(_: string, { steal }: LockOptions, run: (lock: Lock | null) => unknown) {
      await null;
      if (tab.dead) return new Promise(() => undefined);
      if (held && !steal) return run(null);
      held?.stolen(new DOMException('Somebody else has it', 'AbortError'));
      const own = { tab, stolen: (_why: unknown): void => undefined };
      const over = new Promise((_, fail) => { own.stolen = fail; });
      held = own;
      return Promise.race([over, Promise.resolve(run({} as Lock)).then(() => { if (held === own) held = undefined; })]);
    },
  }) as unknown as LockManager;
  /** A phone without power: every tab stops in the middle of what it does. */
  const wrote = () => { world.writes++; if (world.dying && --world.dying === 0) live().forEach(die); };
  write = wrote;
  noRoom = () => world.full;

  /** A mark that had no room is known to one page only, and goes with it. */
  const forgetMarks = () => { for (const id of proven) if (listIn(kept, 'mine').find((e) => e.id === id)?.proven === undefined && world.wasFull) proven.delete(id); };
  function took(tab: Tab) { if (worker !== tab) forgetMarks(); if (worker && worker !== tab) world.moves++; worker = tab; world.tellTabs = true; }
  const storeOf = (tab: Tab): Store => ({
    ...(!lasting && { lasting: false }),
    getItem: (name) => (tab.dead ? null : kept.get(name) ?? null),
    key: (n) => (tab.dead ? null : [...kept.keys()][n] ?? null),
    get length() { return tab.dead ? 0 : kept.size; },
    removeItem: (name) => { if (tab.dead) return; stirs++; kept.delete(name); if (name === WORKS) took(tab); wrote(); },
    setItem(name, value) {
      if (tab.dead) throw Error('This page is gone');
      stirs++;
      if (world.full && (value.length > (kept.get(name)?.length ?? 0))) throw new DOMException('no room', 'QuotaExceededError');
      // Each page tries once whether there is room, and takes that away again.
      if (name !== WORKS && name !== '1994:try' && worker !== tab) wrongs.push(`M: a quiet tab wrote ${name}`);
      kept.set(name, value);
      if (name === WORKS) took(tab);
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
      case 'find_records': return shop.find(text('query')).map((row) => (world.blind ? { ...row, values: Object.fromEntries(Object.entries(row.values).filter(([key]) => key !== 'address')) } : row));
      case 'preview_undo': return shop.preview(text('target_job_id'), args.expected_head as number);
      case 'request_undo': return shop.undo(text('request_id'), text('preview_id'));
      default: throw Error(`Not in this test: ${name}`);
    }
  }

  /** An answer of the database says under which rights it was given. */
  const under = (data: unknown) => (data && typeof data === 'object' && 'stateVersion' in data ? shuffled({ ...data, rightsVersion: world.rights } as object as JobInSnapshot) : data);
  /** The ticket of each tab: what the person could see when the door gave it. */
  const rightsOf = new WeakMap<Tab, number>();
  const tells = (tab: Tab, receipt: ReceiptView, rights: number) => { const says = saysOf(receipt); tab.told.set(says, Math.max(rights, tab.told.get(says) ?? 0)); /* Two tabs of one browser have one list. */ for (const each of tabs) each.news.set(receipt.jobId, (each.news.get(receipt.jobId) ?? 0) + 1); };
  const names = (tab: Tab, { id, stateVersion }: JobInSnapshot) => { tab.named.set(id, Math.max(stateVersion, tab.named.get(id) ?? 0)); };
  /** The boxes of a receipt come in any order. */
  const shuffled = (job: JobInSnapshot): JobInSnapshot => (job.receipt && by.luck(20) ? { ...job, receipt: { ...job.receipt, fields: job.receipt.fields.toReversed() } } : job);

  /** A bad machine: one entry of a picture comes damaged, damaged beside the good one, or a second time with something else under the same version. */
  function spoiled(jobs: JobInSnapshot[]): { jobs: JobInSnapshot[]; two?: JobInSnapshot } {
    if (!world.faults || !jobs.length || !by.luck(6)) return { jobs };
    const one = by.of(jobs);
    const beside = (other: JobInSnapshot) => jobs.flatMap((job) => (job !== one ? [job] : by.luck(50) ? [job, other] : [other, job]));
    // Its receipt is the one of another entry, or it is not there. The state beside it can be read, and it is the right one or another one.
    const state = by.luck(40) ? one.state : by.of((['saved', 'undone', 'unsure'] as const).filter((other) => other !== one.state));
    const receipt = by.luck(70) || state !== 'saved' ? { ...(one.receipt ?? { rev: 1, hidden: [], fields: [] }), jobId: by.uuid() } : undefined;
    const bad = { ...one, state, queuePosition: undefined, receiptTooLarge: undefined, receipt } as JobInSnapshot;
    const how = by.pick({ damaged: 3, beside: 3, two: 4 });
    happened.add(`a picture with an entry that is ${how}`);
    if (how !== 'two') hurt.add(one.id);
    // Two states under one version, and it does not matter that only one of the two receipts could be read.
    if (how !== 'two' && state !== one.state) { happened.add('a damaged entry with another state'); unclear.set(one.id, Math.max(one.stateVersion, unclear.get(one.id) ?? 0)); }
    if (how === 'beside') return { jobs: beside(bad), ...(state !== one.state && { two: one }) };
    if (how === 'damaged') return { jobs: jobs.map((job) => (job === one ? bad : job)), ...(state !== one.state && { two: one }) };
    unclear.set(one.id, Math.max(one.stateVersion, unclear.get(one.id) ?? 0));
    const fields = one.receipt?.fields ?? [];
    const other = fields.length && by.luck(50) ? { ...one, receipt: { ...one.receipt!, fields: fields.map((f, n) => (n === fields.length - 1 ? { ...f, found: 'BOB' } : f)) } }
      : { id: one.id, kind: one.kind, stateVersion: one.stateVersion, state: one.state === 'set_aside' ? 'unsure' as const : 'set_aside' as const };
    return { jobs: beside(other), two: one };
  }

  /** This person may not read, says the shop. */
  function refuses(tab: Tab) { happened.add('a 403'); Object.assign(tab, { sure: -Infinity, noes: tab.noes + 1, refused: tab.socket }); }
  function drop(tab: Tab) { const wire = tab.socket; if (wire?.open) { wire.open = false; wire.onclose?.call(wire as unknown as WebSocket, new CloseEvent('close')); } }

  function open(): Tab {
    const tab = { dead: false, sure: -Infinity, noes: 0, heard: new Map(), named: new Map(), hinted: new Map(), counted: new Map(), news: new Map(), doubted: new Map(), doubts: new Map(), told: new Map(), torn: new Map() } as unknown as Tab;
    if (!kept.has('1994:sample')) kept.set('1994:sample', '"none"');
    tab.one = oneTab(() => storeOf(tab) as Storage, withLocks ? locksOf(tab) : undefined);
    const session = openSession(() => storeOf(tab), Date.now, by.uuid, '1994', { over: false, may: tab.one.may });
    // A doubt that was written down begins again with the page. With a full storage that can be one that an answer had ended.
    for (const { id, since } of session.mine()) if (since !== undefined) tab.doubts.set(id, since);
    const now = openNow(atRest(true, session.mine(), session.toGo()));

    const rpc = (name: string, args: Record<string, unknown>) => new Promise<Answer>((done) => {
      stirs++;
      // The key of a shop says which one is asked.
      const own = shops.get(args.guest_credential as string);
      const id = name === 'add_job' ? (args.job as Typed).id : (args.request_id ?? args.job_id) as string | undefined;
      const goes = name === 'add_job' || name === 'request_undo';
      if (tab.dead) return done(BROKEN);
      if (worker !== tab) wrongs.push(`M: a quiet tab asked for ${name}`);
      if (goes && out.get(id!) === 'went') wrongs.push(`C: ${name} went out again before anybody asked about ${id}`);
      if (goes) { out.set(id!, 'went'); sends.set(id!, (sends.get(id!) ?? 0) + 1); }
      const run = (): Answer => { try { const data = ask(own, name, args); return { data: own && !Array.isArray(data) ? under(lessOf(own, world.blind)(data)) : data, error: null }; } catch (error) { return { data: null, error: error as { code: string }, status: (error as { status?: number }).status ?? 500 }; } };
      const doubts = tabs.map((each) => [each, each.doubts.get(id!)] as const);
      if (name === 'request_undo' && now.get().page?.headRev !== heads.get(args.preview_id as string)) wrongs.push(`H: a yes to a preview of an older book went out for ${id}`);
      /** What was said of it up to now. */
      const words = () => (now.get().page?.forAll ?? 0) + (now.get().page?.words.get(id!) ?? 0) + (tab.counted.get(id!) ?? 0);
      const [before, head] = [words(), now.get().page?.headRev ?? 0];
      const [went, noes] = [Date.now(), tab.noes];
      const give = (answer: Answer, moment = own?.moment ?? 0) => {
        stirs++;
        if (tab.dead) return done(BROKEN);
        // The page gave this question up, so the answer is late.
        const over = name === 'read_job' && Date.now() - went >= 25000;
        if (over) happened.add('an answer after its time');
        // It was asked for before the newest word came in. So it proves nothing and ends no doubt, and the page has to ask again.
        if (id && !answer.error && name !== 'preview_undo' && (over || before !== words())) { happened.add(now.get().page?.forAll ? 'an answer from before a newer word' : 'an old answer and no picture'); const late = answer.data as JobAnswer | null; if (late) tab.hinted.set(id, Math.max(late.stateVersion, tab.hinted.get(id) ?? 0)); return done(answer); }
        const own = answer.data as JobAnswer | null;
        if (name === 'read_job' && !answer.error && noes === tab.noes) tab.sure = Math.max(tab.sure, went);
        if (answer.error?.code === '42501') refuses(tab);
        if (id && !answer.error && name !== 'preview_undo' && !(own && own.rightsVersion < (now.get().page?.rights ?? 0)) && !(own?.state === 'saved' && head !== (now.get().page?.headRev ?? 0))) tab.counted.set(id, (tab.counted.get(id) ?? 0) + 1);
        if (name === 'preview_undo' && answer.data) { const { previewId, expectedHead } = answer.data as { previewId: string; expectedHead: number }; heads.set(previewId, expectedHead); }
        // An answer to a question from before the doubt does not end it. Every tab reads the same note about the entry, so it ends for all of them.
        if (!answer.error && answer.data && id) for (const [each, doubt] of doubts) if (each.doubts.get(id) === doubt) each.doubts.delete(id);
        const said = answer.data as { id?: string; receipt?: ReceiptView; rightsVersion?: number } | null;
        if (said?.receipt) { receipted.add(said.receipt.jobId); tells(tab, said.receipt, said.rightsVersion!); }
        if (!answer.error && said?.id) names(tab, said as JobInSnapshot);
        if (!answer.error && said?.id) tab.heard.set(said.id, Math.max(moment, tab.heard.get(said.id) ?? 0));
        if (name === 'read_job' && !answer.error && answer.data === null) { out.set(id!, 'not there'); denied.add(id!); }
        // A no to a later send says nothing about the one before.
        if (goes && answer.error?.code) { const before = name === 'add_job' && sends.get(id!)! > 1; if (before) happened.add('a no after an earlier send'); out.set(id!, before ? 'no, but it went before' : 'not there'); }
        done(answer);
      };
      if (world.offline) return give(BROKEN);
      // A shop that does not find what it has. The page must not make "not typed in" of it, when anybody had named the entry before.
      const named = session.mine().find((e) => e.id === id);
      const known = versionOf(now.get(), id!);
      if (name === 'read_job' && own?.jobs.has(id!) && named?.taken && named.of === undefined && (world.forgets || (world.faults && by.luck(6)))) {
        happened.add('a shop that did not find it');
        tab.sure = Date.now();
        proven.delete(id!); tab.torn.delete(id!); tab.doubts.set(id!, Math.max(known, tab.doubts.get(id!) ?? 0));
        stirs++;
        return done({ data: null, error: null });
      }
      const how = world.loseAnswers && goes ? 'answerLost' : world.faults ? by.pick({ good: 60 / bad, lost: 8, answerLost: 9, late: 6, held: 5, strange: 1, refused: name === 'read_job' || name === 'find_records' ? 2 : 0, no: goes ? (sends.get(id!)! > 1 ? 8 : 1) : 0 }) : 'good';
      if (how === 'lost') return give(BROKEN);
      if (how === 'answerLost') { run(); return give(BROKEN); }
      if (how === 'strange') {
        const { data } = run();
        if (!data || !('stateVersion' in (data as object)) || by.luck(50)) return give({ data: null, error: { code: '' }, status: 200 });
        // The answer of another shop, under the same number.
        happened.add('an answer of another shop');
        return done({ data: { ...data, shopId: by.uuid() }, error: null });
      }
      // This person may not read at the moment. That says nothing about the entry.
      if (how === 'refused') return give({ data: null, error: { code: '42501' }, status: 403 });
      if (how === 'no') return give({ data: null, error: { code: 'P0001' }, status: 400 });
      // The request itself is slow, or the shop answered at once and that answer is slow.
      if (how === 'held') return void late.push({ tab, name, run: () => { const answer = run(); give(answer); } });
      const answer = run();
      const moment = own?.moment;
      if (how === 'late') return void late.push({ tab, name, run: () => give(answer, moment) });
      give(answer, moment);
    });

    const request = async (url: string, init: RequestInit) => {
      stirs++;
      const { shopId } = JSON.parse(String(init.body)) as { shopId: string };
      if (tab.dead || world.offline || (world.faults && by.luck(8 * bad))) throw new TypeError('Failed to fetch');
      if (shops.get(shopId)!.over) return new Response(null, { status: 410 });
      if (!url.endsWith('/door')) return Response.json({ state: 'starting' }, { status: 202 });
      if (world.faults && by.luck(3)) { refuses(tab); return new Response(null, { status: 403 }); }
      // Before its first door a page takes it that the person may see everything.
      if (!!tab.blind !== world.blind) tab.told.clear();
      tab.blind = world.blind;
      rightsOf.set(tab, world.rights);
      return Response.json({ source: 'aws', url: 'wss://machine.example/live', token: 'only-for-this-test', port: 8080, endsAt: LATER, sees: world.blind ? 'no_screen' : 'everything' });
    };
    class Socket extends Wire {
      constructor() {
        const shop = shops.get(now.get().shopId!)!;
        super(shop, () => world.faults && !!shop.old.length && by.luck(20), !!tab.blind, rightsOf.get(tab) ?? 1);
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
    let starts = true;
    const connect: Connect = async (options) => tab.line = openLine({ ...options, addresses: { url: '', key: '', gate: 'https://gate.example' }, rpc, request, Socket, clock });
    const nothing = async () => undefined;
    const practise: Practise = async ({ session: book, now: page, onGone }) => {
      if (!starts) throw Error('The file did not come');
      tab.leavePractice = () => onGone(Error('The book is gone'));
      page.set({ practice: 'open', link: 'open', shop: true, shopId: 'practice' });
      const no = () => Promise.reject(Error('The practice copy cannot do this'));
      return tab.line = { async send(entry) { book.sent(entry.id); book.mark(entry.id, { taken: true, shopId: 'practice' }); page.set({ mine: book.mine() }); }, close: nothing, look: nothing, again: nothing, giveKeyboard: nothing, press: nothing, read: async () => true, ask: no, cut: no, takeKeyboard: no, find: no, previewUndo: no, undo: no, restore: no };
    };
    function Phone() {
      const said = useSyncExternalStore(now.subscribe, now.get);
      const [spoken, speak] = useState(words);
      tab.speak = speak;
      const { line, start } = useLine(connect, practise, session, now, customer, tab.one);
      tab.practice = (does) => { starts = does; start(); };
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
        if (world.tellTabs) { world.tellTabs = false; still = -1; window.dispatchEvent(new StorageEvent('storage', { key: WORKS })); }
      }
    });
    for (const tab of tabs.splice(0)) if (tab.dead) act(() => tab.root.unmount()); else tabs.push(tab);
  }

  /** The machine's words arrive, one after the other. One that is lost leaves a gap in the numbers. */
  function hear(tab: Tab, most = Infinity) {
    const wire = tab.socket;
    for (let n = 0; n < most && !tab.dead && wire?.open && wire.pipe.length; n++) {
      const { moment, about, event: whole } = wire.pipe.shift()!;
      const less = lessOf(wire.shop, wire.blind, moment);
      // The machine sees that the ticket is about other rights, and ends the line. What it said before that was for the old ones.
      if (whole.t === 'over') return drop(tab);
      const { jobs, two } = spoiled(((whole.jobs as JobInSnapshot[] | undefined) ?? []).map((job) => shuffled(less(job))));
      const event = less(whole.jobs ? { ...whole, jobs, rightsVersion: wire.rights } : whole);
      const words = whole.jobs ? jobs : whole.t === 'job' ? [event as unknown as JobInSnapshot] : [];
      for (const { receipt } of words) if (receipt) { receipted.add(receipt.jobId); tells(tab, receipt, wire.rights); }
      stirs++;
      wire.seq++;
      if (world.faults && by.luck(5)) { wire.missed = true; continue; }
      // The machine knows that one did not arrive, and the page sees it at the next one. Before the first word of a line there is nothing to miss.
      if (wire.missed && wire.heard) tab.atLoss = new Map(tab.counted);
      [wire.missed, wire.heard] = [false, true];
      for (const job of words) names(tab, job);
      if (wire !== tab.refused) tab.sure = Date.now();
      const ids = about === 'all' ? [...wire.shop.jobs.keys()] : about;
      for (const id of ids) tab.heard.set(id, Math.max(moment, tab.heard.get(id) ?? 0));
      wire.onmessage?.call(wire as unknown as WebSocket, new MessageEvent('message', { data: JSON.stringify({ ...event, shopId: wire.shop.id, fence: 2, seq: wire.seq }) }));
      const { page } = tab.now.get();
      // It took the picture, and that one told it all again.
      if (whole.jobs && page && !page.needSnapshot) tab.atLoss = undefined;
      // The picture that it asks for now is often here within the same step. So this one rule looks at once.
      wrongs.push(...lossOf(tab));
      if (two && page && !page.needSnapshot && page.eventNo === whole.eventNo && page.lineRights === wire.rights) tab.torn.set(two.id, two.stateVersion);
    }
  }

  return {
    worker: () => worker, world, denied, receipted, proven, shops, tabs, kept, late, out, happened, wrongs, live, open, quiet, hear, newShop, die,
    drop, unclear, hurt,
    /** Somebody changes what every person here may see. The machine ends each line at once, or a little later. */
    rights(now: boolean) {
      world.blind = !world.blind;
      world.rights++;
      for (const tab of live()) if (now) drop(tab); else tab.socket?.pipe.push({ moment: 0, about: [], event: { t: 'over' } });
      if (!now) happened.add('other rights, and the line lives on');
    },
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
    written: () => listIn(kept, 'mine').reverse(),
    waits: () => listIn(kept, 'waiting'),
    /** The page of yesterday wrote something, and knows nothing of shops of other people. */
    yesterday(entry: Mine) {
      if (!lasting || world.full) return false;
      for (const part of ['mine', 'waiting'] as const) kept.set(`1994:${part}`, JSON.stringify(part === 'mine' ? [entry, ...listIn(kept, part).reverse()] : [...listIn(kept, part), entry]));
      return true;
    },
  };
}
export type Browser = ReturnType<typeof browser>;
