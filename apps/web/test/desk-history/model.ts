// A simple shop that knows everything, two tabs with the real line, and any order of what can happen to them.
// Whatever the page says is compared with that shop. Nothing in here comes from the code that is tested, except through `Face`.
import { ReceiptView, type JobInSnapshot, type JobKind, type LiveEvent } from '@1994/contract';
import type { Line, Now, NowStore } from '../../src/app/now';
import { openPracticeLine } from '../../src/app/practiceLine';
import { startPractice } from '../../src/app/startPractice';
import { LATER, phone, timers } from '../app/real-line';
import { boxesOf, form } from './facts';

/** Always the same numbers for the same seed, so a failure can be looked at again. */
const dice = (seed: number) => (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
let number = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++number).padStart(12, '0')}`;

type Way = 'restore' | 'undo' | 'cut';
/** What the page says now. `entry` of a cut: null = it says that there was none. */
export interface Claim { kind: Way | 'file'; id?: string; says: 'done' | 'no' | 'open' | 'unknown'; entry?: string | null }
/** The page of one tab, as the person meets it. */
export interface Face {
  ask(kind: Way, at: string): void;
  /** A yes would go out now. */
  ready(): boolean;
  yes(): void;
  no(): void;
  claims(): Claim[];
  /** Every word about the shop that is on the screen. */
  text(): string;
  again(id: string): void;
}
/** `see`: a place on the screen says which entries it draws. Only about these the shop is asked. */
export type Show = (now: () => Now, line: () => Line, see: (place: string, ids: readonly string[]) => void) => Face & { changed?(): void };

interface Job { id: string; kind: JobKind; state: JobInSnapshot['state']; v: number; name?: string; of?: string; to?: number; head?: number; /** The record that it made, or took out. */ key?: string; receipt?: ReceiptView }
type Book = Map<string, { rev: number; name: string }>;
class Shop {
  rights = 1; fence = 1; head = 1; eventNo = 1; power = 'on' as 'on' | 'stopped'; jobs: Job[] = [];
  books = new Map<number, Book>([[1, new Map([['1', { rev: 1, name: `OLD${++number}X` }]])]]);
  hears: ((e: object) => void)[] = [];
  constructor(readonly id: string, readonly place: 'cloud' | 'practice' = 'cloud') {}
  get book() { return this.books.get(this.head)!; }
  get busy() { return this.jobs.find((j) => j.state === 'typing' || j.state === 'checking'); }
  get next() { return this.busy ?? this.jobs.find((j) => j.state === 'waiting'); }
  find(id: string | undefined) { return this.jobs.find((j) => j.id === id); }
  add(job: Omit<Job, 'state' | 'v'>) { const one: Job = { ...job, state: 'waiting', v: 1 }; this.jobs.push(one); this.tell(one); return one; }
  say(e: object) { for (const hear of this.hears) hear(e); }
  tell(job: Job) { this.eventNo++; this.say({ t: 'job', headRev: this.head, ...this.view(job) }); }
  to(job: Job, state: Job['state']) { job.state = state; job.v++; this.tell(job); }
  view({ id, kind, state, v, receipt }: Job): JobInSnapshot {
    // For one that was taken back the database needs none.
    const shown = state === 'saved' || (state === 'undone' && v % 2) ? receipt : undefined;
    return clone({ id, kind, state, stateVersion: v, ...(state === 'waiting' && { queuePosition: this.jobs.filter((j) => j.state === 'waiting').findIndex((j) => j.id === id) }), ...(shown && { receipt: shown }) });
  }
  /** How the database gives back a job. */
  answer(job: Job) { return { ...this.view(job), shopId: this.id, rightsVersion: this.rights }; }
  picture(most: number) {
    const open = this.jobs.filter((j) => ['waiting', 'typing', 'checking'].includes(j.state));
    return { t: 'snapshot', headRev: this.head, eventNo: this.eventNo, rightsVersion: this.rights, power: this.power, paused: false, jobs: [...open, ...this.jobs.filter((j) => !open.includes(j)).slice(-most)].map((j) => this.view(j)) };
  }
  /** One step of the computer. `bad` = it goes wrong in some way. */
  step(bad: number) {
    const job = this.next;
    if (!job || this.power !== 'on') return;
    if (job.state === 'waiting') return this.to(job, 'typing');
    if (job.state === 'typing') return this.to(job, 'checking');
    if (bad === 1) return this.to(job, 'refused');
    if (bad === 2) return this.to(job, 'unsure');
    const before = this.book;
    const book = new Map(before);
    const rev = this.head + 1;
    let named: object;
    if (job.kind === 'add') {
      // The old program gives the first free place again.
      let key = 1;
      while (book.has(String(key))) key++;
      book.set(String(key), { rev, name: job.name! });
      job.key = String(key);
      named = { file: form.file, changedRowKey: job.key, fields: boxesOf(job.key, { name: job.name! }) };
    } else if (job.kind === 'undo') {
      const was = this.find(job.of)!;
      const key = job.key = was.key!;
      if (was.state !== 'saved' || book.get(key)?.rev !== was.receipt!.rev) return this.to(job, 'refused');
      book.delete(key);
      named = { targetJobId: was.id, goneRowKey: key, file: form.file, laterJobsSame: true };
    } else {
      if (job.head !== this.head) return this.to(job, 'conflict');
      named = { sameAsRev: job.to };
      // 3 = a shop that says saved and did not put it back.
      if (bad !== 3) { book.clear(); for (const [key, row] of this.books.get(job.to!)!) book.set(key, row); }
    }
    this.head = rev;
    this.books.set(rev, book);
    job.receipt = ReceiptView.parse({ jobId: job.id, place: this.place, kind: job.kind, rev, device: 'Phone', ms: 5, rowsBefore: before.size, rowsAfter: book.size, fields: [], hidden: [], ...named });
    if (job.kind === 'add') this.say({ t: 'record', op: 'upsert', rev, formId: 'customer', key: job.key, rowVersion: 1, hash: 'a'.repeat(64), values: { name: job.name } });
    if (job.kind === 'undo') { const was = this.find(job.of)!; was.state = 'undone'; was.v++; this.say({ t: 'record', op: 'delete', rev, formId: 'customer', key: job.key, rowVersion: 2 }); }
    if (job.kind === 'restore' && bad !== 3) for (const j of this.jobs) {
      if (!j.receipt || j === job) continue;
      // What the copy lacks is undone, and what it has stands again.
      const state = j.receipt.rev > job.to! ? 'undone' : j.kind === 'add' && ![...book.values()].some((r) => r.rev === j.receipt!.rev) ? 'undone' : 'saved';
      if (j.state !== state) { j.state = state; j.v++; }
    }
    this.to(job, 'saved');
  }
  /** Another machine. What was typed goes back into the line, and what was finished can go on. */
  takeover(keep: boolean) {
    this.fence++;
    const { busy } = this;
    if (busy && !(keep && busy.state === 'checking')) this.to(busy, 'waiting');
  }
}

interface Cut { id: string; shop: Shop; state: 'asked' | 'stopped' | 'starting' | 'ready' | 'failed'; stopped: boolean }
interface Yes { kind: Way; shop: string; target: string; head: number; entry?: string; id?: string }
/** What the person had before their eyes when the question opened, read without the code that is tested. */
interface Seen { shop?: string; mode?: string; sees?: boolean; fence?: number; head?: number; entry?: string; v?: number }

/** Gives back what was wrong. `met` counts what the page said, so a page that says nothing is no good page. */
export async function run(seed: number, show: Show, met = new Map<string, number>(), steps = 60): Promise<string[]> {
  const roll = dice(seed * 7919);
  const often = (percent: number) => roll(100) < percent;
  const one = <T,>(all: readonly T[]): T | undefined => all[roll(all.length)];
  const wrong = new Set<string>();
  const time = timers();
  /** As in the browser: what is due starts, and nobody waits until it is done. */
  const clock = { ...time, later: (ms: number, run: () => Promise<void>) => time.later(ms, async () => { void run(); }) };
  const shops = new Map<string, Shop>();
  /** Somebody typed there before, so there is something to put back and to take back from the start. */
  const shopOf = (id: string) => {
    let shop = shops.get(id);
    if (!shop) {
      shops.set(id, shop = new Shop(id));
      for (let i = roll(4); i > 0; i--) { shop.add({ id: uuid(), kind: 'add', name: `N${++number}X` }); for (let k = 0; k < 3; k++) shop.step(0); }
    }
    return shop;
  };
  const sees = new Map<string, boolean>();
  /** These say no to every question about a value. */
  const closed = new Set<string>();
  const values = (shop: string) => { if (closed.has(shop)) throw { code: '42501', status: 403 }; };
  const cuts: Cut[] = [];
  const open: (() => void)[] = [];
  const gave: Yes[] = [];
  const came: string[] = [];
  /** What a page called not done, and no shop has it. */
  const denied = new Set<string>();
  /** Every request that reaches the shop is the one that a person said yes to. */
  const asked = (kind: Way, shop: string, target: string, id: string, head?: number) => {
    // A request that got lost never came here, so a new one belongs to the newest yes.
    const same = (y: Yes) => y.kind === kind && y.shop === shop && y.target === target && (head === undefined || y.head === head);
    const yes = gave.find((y) => same(y) && y.id === id) ?? gave.findLast((y) => same(y) && !y.id);
    // Only an undo goes once more without a person.
    if (kind === 'restore') { came.push(id); if (came.filter((x) => x === id).length > gave.filter(same).length) wrong.add(`request: a restore went again by itself (seed ${seed})`); }
    if (yes) yes.id = id; else wrong.add(`request: ${kind} came without a yes to exactly that (seed ${seed})`);
  };
  /** The shop takes the request. */
  const takes = (shop: Shop, job: Omit<Job, 'state' | 'v'>) => { if (denied.has(job.id)) wrong.add(`${job.kind}: called not done, and its request came after that (seed ${seed})`); return shop.answer(shop.add(job)); };
  let calm = false;
  /** The next answers come now, or none of them comes before it is let go. */
  let next: 'now' | 'held' | undefined;
  /** An answer comes now, comes later, is lost on its way back, or the question never arrives, or arrives late: also when nobody waits for it any more. */
  const answer = async <T,>(work: () => T): Promise<T> => {
    const how = calm || next === 'now' ? 9 : next === 'held' ? 2 : roll(10);
    if (how === 0) throw { status: 503 };
    if (how === 5) await new Promise<void>((done) => { open.push(done); });
    const is = work();
    if (how === 1) throw { status: 503 };
    if (how < 5) await new Promise<void>((done) => { open.push(done); });
    return is;
  };
  const world = phone({
    computer: true, clock,
    async cut(url, init) {
      if (url.endsWith('/cut')) {
        const { shopId, when } = JSON.parse(String(init.body)) as { shopId: string; when: string };
        try {
          return await answer(() => {
            const cut: Cut = { id: uuid(), shop: shopOf(shopId), state: 'asked', stopped: false };
            asked('cut', shopId, when, cut.id);
            if (often(15)) return new Response(null, { status: 409 });
            cuts.push(cut);
            return Response.json({ cutId: cut.id }, { status: 202 });
          });
        } catch { throw new TypeError('no line'); }
      }
      const cut = cuts.find((c) => url.endsWith(c.id))!;
      try { return await answer(() => Response.json({ cutId: cut.id, state: cut.state })); } catch { throw new TypeError('no line'); }
    },
  });
  const refuse = (message: string) => { throw { code: 'P0001', status: 400, details: message }; };
  world.gate.door = async (shopId) => (world.over.has(shopId) ? new Response(null, { status: 410 }) : Response.json({ source: 'aws', url: 'wss://machine.example/live', token: 'only-for-this-test', port: 8080, endsAt: LATER, sees: sees.get(shopId) === false ? 'no_screen' : 'everything' }));
  const previews = new Map<string, { shop: Shop; entry: string; head: number; key: string }>();
  world.database.read_job = (id) => answer(() => { const shop = [...shops.values()].find((s) => s.find(id)); if (shop) values(shop.id); return shop ? shop.answer(shop.find(id)!) : null; });
  // Nobody says here that an entry goes again. So one that the shop had, and forgot, never comes here a second time.
  world.database.add_job = async (job) => { wrong.add(`request: an entry went again by itself (seed ${seed})`); return shopOf(job.shopId).answer(shopOf(job.shopId).find(job.id) ?? shopOf(job.shopId).add({ id: job.id, kind: 'add', name: 'AGAIN1X' })); };
  Object.assign(world.others, {
    preview_undo: (args: Record<string, unknown>) => answer(() => {
      const shop = shopOf(String(args.shop_id));
      values(shop.id);
      const was = shop.find(String(args.target_job_id));
      const key = was?.key;
      if (args.expected_head !== shop.head) return refuse('book_moved');
      if (was?.state !== 'saved' || !key || shop.book.get(key)?.rev !== was.receipt!.rev) return refuse('changed_later');
      if (often(20)) return null;
      const id = uuid();
      previews.set(id, { shop, entry: was.id, head: shop.head, key });
      return { previewId: id, targetJobId: was.id, expectedHead: shop.head, laterJobs: 0, endsAt: LATER, gone: [{ file: 'CVBCLIEN.DBF', rowNumber: 1, key, before: { [form.rowKey.box!]: key, name: was.name! }, after: null, beforeBytes: null, afterBytes: null }] };
    }),
    request_undo: ({ request_id, preview_id }: Record<string, unknown>) => answer(() => {
      const { shop, entry, head } = previews.get(String(preview_id))!;
      const id = String(request_id);
      asked('undo', shop.id, entry, id, head);
      if (shop.find(id)) return shop.answer(shop.find(id)!);
      if (head !== shop.head) return refuse('book_moved');
      return takes(shop, { id, kind: 'undo', of: entry });
    }),
    restore_copy: ({ request_id, rev, expected_head, shop_id }: Record<string, unknown>) => answer(() => {
      const shop = shopOf(String(shop_id));
      const id = String(request_id);
      asked('restore', shop.id, String(rev), id, Number(expected_head));
      if (shop.find(id)) return shop.answer(shop.find(id)!);
      if (expected_head !== shop.head) return refuse('book_moved');
      return takes(shop, { id, kind: 'restore', to: Number(rev), head: shop.head });
    }),
    find_records: ({ shop_id, query }: Record<string, unknown>) => answer(() => { values(String(shop_id)); return [...shopOf(String(shop_id)).book].filter(([key]) => key === query).map(([key, row]) => ({ rev: row.rev, formId: 'customer', key, rowVersion: 1, hash: 'a'.repeat(64), values: { name: row.name }, copy: 'c'.repeat(64) })); }),
  });

  class Tab {
    at = world.open();
    store: NowStore = this.at.now;
    line: Line = this.at.line;
    book?: Shop;
    back?: () => void;
    queue: { shop: string; fence: number; e: object }[] = [];
    last?: { shop: string; fence: number; e: object };
    seq = 0; socket = 0;
    face = show(() => this.store.get(), () => this.line, (place, ids) => this.store.see(place, ids));
    was?: Seen;
    dead = false;
    gave: Yes[] = [];
    saw = '';
    heard = new Set<Shop>();
    now = () => this.store.get();
    shop() { const { shopId } = this.now(); return shopId ? shops.get(shopId) : undefined; }
    /** A machine shows a page that just came its picture, but not always at once. */
    greet() { if (!this.book && this.at.sockets.length !== this.socket && this.at.sockets.at(-1)?.onmessage && often(70)) this.picture(); }
    /** Hears the shop that it is in from now on. */
    listen() {
      const shop = this.now().shopId && (this.book ?? shopOf(this.now().shopId!));
      if (!shop || this.heard.has(shop)) return;
      this.heard.add(shop);
      shop.hears.push((e) => (this.book ?? this.shop()) === shop && this.queue.push({ shop: shop.id, fence: shop.fence, e: clone(e) }));
    }
    deliver(all = 1) {
      for (let i = 0; i < all && this.queue.length; i++) this.receive(this.queue.shift()!);
    }
    receive(one: { shop: string; fence: number; e: object }) {
      this.last = one;
      if (this.book) return this.tell?.({ ...one.e, shopId: one.shop, fence: one.fence, seq: ++this.seq } as LiveEvent);
      const socket = this.at.sockets.at(-1);
      if (!socket?.onmessage) return;
      if (this.at.sockets.length !== this.socket) { this.socket = this.at.sockets.length; this.seq = 0; }
      socket.onmessage.call(socket as unknown as WebSocket, new MessageEvent('message', { data: JSON.stringify({ ...one.e, shopId: one.shop, fence: one.fence, seq: ++this.seq }) }));
    }
    tell?: (e: LiveEvent) => void;
    picture(most = 12) {
      const shop = this.book ?? this.shop();
      if (!shop) return;
      this.deliver(Infinity);
      this.receive({ shop: shop.id, fence: shop.fence, e: shop.picture(most) });
    }
    seen(kind: Way, at?: string): Seen {
      const { page, shopId, phone: { mode } } = this.now();
      const jobs = [...page?.jobs.values() ?? []];
      const first = (all: typeof jobs) => all.find((j) => j.state === 'typing' || j.state === 'checking') ?? all.filter((j) => j.state === 'waiting').sort((a, b) => a.queuePosition! - b.queuePosition!)[0];
      const job = kind === 'cut' ? first(jobs.filter((j) => j.kind === 'add')) ?? first(jobs) : jobs.find((j) => j.id === at);
      return { shop: shopId, mode, sees: this.now().sees, ...(page && { fence: page.fence, head: page.headRev, ...(!page.needSnapshot && { entry: job?.id, v: job?.stateVersion }) }) };
    }
    question?: { kind: Way; at: string };
    ask(kind: Way) {
      if (this.question) return;
      const shop = this.shop();
      const saved = [...this.now().page?.jobs.values() ?? []].filter((j) => j.state === 'saved' && j.kind === 'add');
      const at = kind === 'cut' ? 'now' : one(saved)?.id;
      if (!shop || !at || this.now().page?.needSnapshot !== false) return;
      this.question = { kind, at };
      this.dead = false;
      this.was = this.seen(kind, at);
      this.face.ask(kind, at);
    }
    yes() {
      const { question: q, was } = this;
      if (!q || !this.face.ready()) return;
      const rev = this.shop()?.find(q.at)?.receipt?.rev;
      const yes: Yes = { kind: q.kind, shop: was!.shop!, target: q.kind === 'restore' ? String(rev) : q.at, head: was!.head!, entry: was!.entry };
      this.gave.push(yes);
      gave.push(yes);
      this.question = undefined;
      this.face.yes();
    }
    no() { this.question = undefined; this.face.no(); }
  }
  const settle = async () => { for (let i = 0; i < 3; i++) await new Promise<void>((done) => { setImmediate(done); }); };
  const tabs = [new Tab(), new Tab()];
  const until = async (ok: () => boolean) => { for (let i = 0; i < 400 && !ok(); i++) await settle(); };

  function look(tab: Tab, at: string) {
    const say = (what: string) => wrong.add(`${what} (seed ${seed}, ${at})`);
    const now = tab.now();
    tab.face.changed?.();
    const key = `${now.shopId} ${now.phone.mode} ${now.link === 'ended'}`;
    if (key !== tab.saw) { if (tab.saw && !/^undefined/.test(tab.saw)) { tab.gave = []; if (tab.question) tab.dead = true; } tab.saw = key; }
    if (tab.question) {
      const is = tab.seen(tab.question.kind, tab.question.at);
      if ((Object.keys(is) as (keyof Seen)[]).some((k) => is[k] !== tab.was![k])) tab.dead = true;
      if (tab.face.ready()) {
        if (tab.dead) say(`question: a yes to ${tab.question.kind} is still taken after something changed`);
        else if (!now.page || now.page.needSnapshot) say('question: a yes is taken while the page waits');
      }
    }
    for (const c of tab.face.claims()) {
      met.set(`${c.kind} ${c.says}`, (met.get(`${c.kind} ${c.says}`) ?? 0) + 1);
      const shop = (c.id && [...shops.values()].find((s) => s.find(c.id))) || tab.shop();
      const job = shop?.find(c.id);
      const mine = tab.gave.some((y) => y.kind === c.kind && (c.kind === 'cut' || !y.id || y.id === c.id));
      if (c.kind !== 'file' && !mine) { say(`other: ${c.kind} of somebody else is shown as ours`); continue; }
      if (c.kind === 'file') {
        const entry = shop?.find(c.entry!);
        const key = entry?.key;
        if (!entry?.receipt || !now.page || shop!.books.get(now.page.headRev)?.get(key!)?.rev !== entry.receipt.rev) say('file: an entry is said to be in the file, and is not');
        continue;
      }
      if (c.kind === 'cut') {
        const q = tab.gave.findLast((y) => y.kind === 'cut')!;
        if (c.entry !== undefined && (c.entry ?? undefined) !== q.entry) say(`cut: it is told of ${c.entry === null ? 'no' : 'another'} entry`);
        const cut = cuts.find((x) => x.id === q.id);
        if (c.says === 'done' && !cut?.stopped) say('cut: the power never stopped');
        if (c.says === 'no' && cut?.stopped) say('cut: called not done, and the power stopped');
        continue;
      }
      if (c.says === 'done' && (job?.state !== 'saved' && job?.state !== 'undone')) say(`${c.kind}: called done, and the shop did not do it`);
      if (c.says === 'done' && c.kind === 'restore' && job?.receipt) {
        const [x, y] = [shop!.books.get(job.to!)!, shop!.books.get(job.receipt.rev)!];
        if (JSON.stringify([...x]) !== JSON.stringify([...y])) say('restore: called done, and the newer entries are still there');
      }
      if (c.says === 'done' && !(now.page?.jobs.get(c.id!)?.receipt)) say(`${c.kind}: called done without its receipt in the store`);
      if (c.says === 'no' && !job) denied.add(c.id!);
      if (c.says === 'no' && (job?.state === 'saved')) say(`${c.kind}: called not done, and it was done`);
    }
    // Every name belongs to one entry of one shop. It is on the screen only when the store holds it now.
    const held = JSON.stringify([[...now.page?.jobs.values() ?? []], now.mine.filter((m) => m.shopId === now.shopId)]);
    for (const name of tab.face.text().match(/[A-Z]+\d+X/g) ?? []) if (!held.includes(`"${name}"`)) { say('name: one is on the screen that the store does not hold'); break; }
  }
  const check = async (at: string) => { await settle(); for (const tab of tabs) tab.greet(); await settle(); for (const tab of tabs) { tab.listen(); look(tab, at); } };

  for (const tab of tabs) await until(() => tab.at.sockets.length > 0);
  for (const tab of tabs) { tab.listen(); tab.picture(); }
  await check('start');

  const doings: [weight: number, name: string, run: (tab: Tab) => void | Promise<void>][] = [
    [18, 'step', (tab) => tab.shop()?.step(often(8) ? 1 + roll(3) : 0)],
    [10, 'steps', (tab) => { for (let i = 0; i < 3; i++) tab.shop()?.step(often(3) ? 3 : 0); }],
    [10, 'add', (tab) => { const shop = tab.shop(); if (!shop || (tab.now().link === 'ended' && !tab.book)) return; const job = shop.add({ id: uuid(), kind: 'add', name: `N${++number}X` }); if (often(70)) { const who = tab.book ? tab.at.session.practice() : tab.at.session; who.remember({ id: job.id, shopId: shop.id, kind: 'add', formId: 'customer', formVersion: 1, values: {}, send: { name: job.name! }, taken: true, tried: true }); tab.store.set({ mine: who.mine() }); } }],
    [3, 'thirteen adds', (tab) => { const shop = tab.shop(); for (let i = 0; i < 13; i++) { shop?.add({ id: uuid(), kind: 'add', name: `N${++number}X` }); for (let k = 0; k < 3; k++) shop?.step(0); } }],
    [5, 'somebody else takes an entry back', (tab) => { const was = one(tab.shop()?.jobs.filter((j) => j.kind === 'add' && j.state === 'saved') ?? []); if (was && !tab.book) tab.shop()!.add({ id: uuid(), kind: 'undo', of: was.id }); }],
    [22, 'hear', (tab) => tab.deliver(1 + roll(6))],
    [14, 'picture', (tab) => tab.picture(often(25) ? 2 : 12)],
    [3, 'twice', (tab) => { if (tab.last) tab.receive(tab.last); }],
    [12, 'ask', (tab) => tab.ask((['undo', 'restore', 'cut'] as const)[roll(tab.book ? 1 : 3) + (tab.book ? 2 : 0)]!)],
    [16, 'yes', (tab) => tab.yes()],
    [3, 'no', (tab) => tab.no()],
    [6, 'takeover', (tab) => tab.shop()?.takeover(often(50))],
    [16, 'answer', () => { for (let i = 1 + roll(3); i > 0; i--) open.splice(roll(open.length), 1)[0]?.(); }],
    [5, 'time', () => clock.pass(often(70) ? 2000 : 9000)],
    [8, 'power', (tab) => {
      const cut = cuts.find((c) => !['ready', 'failed'].includes(c.state));
      if (tab.book) { const shop = tab.book; if (shop.power === 'stopped') { shop.power = 'on'; shop.takeover(often(30)); tab.picture(); tab.back?.(); } return; }
      if (!cut) return;
      if (cut.state === 'asked') { if (often(15)) { cut.state = 'failed'; return; } cut.state = 'stopped'; cut.stopped = true; cut.shop.power = 'stopped'; cut.shop.say({ t: 'power', state: 'stopped' }); }
      else if (cut.state === 'stopped') cut.state = 'starting';
      else { cut.state = 'ready'; cut.shop.power = 'on'; cut.shop.takeover(often(40)); }
    }],
    [4, 'another right', (tab) => {
      const shop = tab.shop();
      if (!shop || tab.book) return;
      const how = roll(3);
      if (how === 0) { sees.set(shop.id, sees.get(shop.id) === false); tab.line.again(); }
      if (how === 1) shop.rights++;
      if (how === 2 && !closed.delete(shop.id)) closed.add(shop.id);
    }],
    [3, 'another shop', async (tab) => {
      const { shopId, link } = tab.now();
      if (tab.book || !shopId || link === 'ended') return;
      world.over.add(shopId);
      tab.line.again();
      await until(() => tab.now().link === 'ended');
      look(tab, 'the end of a shop');
      tab.line.again();
      await until(() => tab.now().shopId !== undefined && tab.now().shopId !== shopId);
    }],
    // It goes on from a copy of its database that is a moment old. What it said of that one before can still be on its way.
    [3, 'the shop forgets', (tab) => { const shop = tab.shop(); const at = shop?.jobs.findLastIndex((j) => j.state === 'waiting') ?? -1; if (!tab.book && at >= 0) shop!.jobs.splice(at, 1); }],
    // An answer is on its way, the shop forgets the request and says so, and then that old answer comes.
    [2, 'an old answer after the shop forgot', async (tab) => {
      const shop = tab.shop();
      if (tab.book || !shop || closed.has(shop.id)) return;
      if (!tab.question) tab.ask(often(50) ? 'undo' : 'restore');
      await settle();
      next = 'now';
      tab.yes();
      await settle();
      const ask = tab.now().asks?.findLast((a) => a.q.kind !== 'cut' && shop.find(a.id)?.state === 'waiting');
      const old = open.length;
      next = 'held';
      if (ask) void tab.line.lookAgain(ask.id).catch(() => undefined);
      await settle();
      next = 'now';
      // Nobody waits longer than 25 seconds for an answer. The line brings its pictures all the while.
      for (let i = 0; ask && i < 4; i++) { await clock.pass(7000); tab.picture(); await settle(); }
      if (ask && shop.find(ask.id)?.state === 'waiting') {
        shop.jobs.splice(shop.jobs.findIndex((j) => j.id === ask.id), 1);
        await tab.line.lookAgain(ask.id).catch(() => undefined);
        met.set('old answer', (met.get('old answer') ?? 0) + 1);
      }
      const says = () => tab.face.claims().find((c) => c.id === ask?.id)?.says;
      const before = says();
      for (const go of open.splice(old)) go();
      await settle();
      if (ask && !shop.find(ask.id) && before !== 'open' && says() === 'open') wrong.add(`${ask.q.kind}: an old answer brings back what the shop forgot (seed ${seed})`);
      next = undefined;
    }],
    [2, 'practice', (tab) => practise(tab)],
    [4, 'look again', (tab) => { const c = tab.face.claims().find((x) => x.says === 'unknown' && x.id); if (c) tab.face.again(c.id!); }],
  ];
  /** What startPractice does, with the real line of the practice copy around a simple shop. */
  async function practise(tab: Tab) {
    if (tab.book) return;
    // A line that was left does not write any more, as in useLine.
    tab.store = { ...tab.at.now };
    tab.at.now.set = () => undefined;
    const shop = new Shop(uuid(), 'practice');
    shops.set(shop.id, shop);
    tab.queue = [];
    tab.book = shop;
    await new Promise<void>((ready, fail) => startPractice({
      now: tab.store, session: tab.at.session, newBook: false, leave: () => tab.line.close(), open: async (how, who) => { try { tab.line = await how({ session: who, now: tab.store, form, onError: () => undefined }); ready(); } catch (error) { fail(error); } },
      practise: (options) => openPracticeLine({ ...options, open: (async ({ onEvent }: { onEvent: (e: LiveEvent) => void }) => {
        tab.tell = onEvent; tab.seq = 0;
        tab.picture();
        return {
          shopId: shop.id, save: async () => ({}), stored: () => new Set(), check: async () => undefined, look: () => tab.picture(), close: () => undefined, files: () => [], question: () => undefined, lost: () => new Map(),
          cut: () => { cuts.push({ id: uuid(), shop, state: 'ready', stopped: true }); asked('cut', shop.id, 'now', cuts.at(-1)!.id); tab.deliver(Infinity); shop.power = 'stopped'; shop.say({ t: 'power', state: 'stopped' }); tab.deliver(Infinity); return new Promise<void>((done) => { tab.back = done; }); },
        };
      }) as never }),
    }));
    tab.listen();
  }
  const sum = doings.reduce((n, [weight]) => n + weight, 0);
  for (let i = 0; i < steps; i++) {
    let at = roll(sum);
    const [, name, does] = doings.find(([weight]) => (at -= weight) < 0)!;
    await does(tabs[roll(2)]!);
    await check(`step ${i}, ${name}`);
  }
  // In the end everything that is on its way arrives, and the time goes on. Then each thing that was asked has its end.
  calm = true;
  closed.clear();
  for (let i = 0; i < 3; i++) {
    for (const shop of shops.values()) { shop.power = 'on'; for (let k = 0; k < 60 && shop.next; k++) shop.step(0); }
    for (const cut of cuts) if (cut.state !== 'failed') { cut.state = 'ready'; cut.stopped = true; }
    for (let k = 0; k < 6; k++) { for (const done of open.splice(0)) done(); await settle(); }
    for (const tab of tabs) { tab.back?.(); tab.picture(); }
    // Only now and then so long that the page gives up on a cut.
    await clock.pass(i ? 8000 : seed % 10 ? 40000 : 700000);
    await check('the end');
  }
  // A page that is just finding its line again gets a few more pictures.
  const noEnd = (tab: Tab) => tab.gave.filter((y) => !tab.face.claims().some((c) => c.kind === y.kind && c.says !== 'open'));
  for (let i = 0; i < 12 && tabs.some((tab) => noEnd(tab).length); i++) {
    await clock.pass(8000);
    for (const done of open.splice(0)) done();
    await settle();
    for (const tab of tabs) tab.picture();
  }
  await check('the last look');
  for (const tab of tabs) for (const y of noEnd(tab)) wrong.add(`end: ${y.kind} was asked, and the page names no end (seed ${seed})`);
  for (const tab of tabs) { tab.line.close(); if (tab.book) tab.at.line.close(); }
  return [...wrong];
}
