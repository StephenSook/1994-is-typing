// The line to the old computer: the visitor's shop, the door, the socket and the entries that go out.
// Loaded after the first screen. It writes what it hears into the one store and invents nothing.
import { CONTRACT_VERSION, type CloudJob, type CutStatus, type DoorAnswer, type Form, type GuestShop, type JobAnswer, type UndoPreview } from '@1994/contract';
import { inFile, stands, told as tell, yes, type Question, type When } from '../desk/history/asked';
import { backend } from '../phone/backend';
import { ANSWER_IN, LONGEST_WAIT } from '../phone/clocks';
import { live } from '../phone/live';
import { doubtful, emptied, initial, seeded, heardOf, sure, type Page } from '../phone/page';
import { answer, disturbed, forget, reconnect, under } from '../phone/store';
import { eraseRows, openOutbox } from '../phone/outbox';
import { fromDoor } from '../phone/door';
import { NoSuchJob, readable, refusedPreview, UnclearAnswer } from '../phone/answer';
import { fits, previewFits } from '../phone/match';
import { permanentReason } from '../phone/delivery';
import { outboxOf, UNKNOWN, type Addresses, type Mine, type Session } from '../session';
import { dropDatabase } from './forget';
import { asker, type Said } from './asker';
import { after, type Happened, NEW } from './job';
import { elsewhere, hidden, inEpoch, jobOf, letGo, LetGo, over as isOver, savedBy, settled, told, mayLeave, type Line, type Now, type NowStore } from './now';
import { previews, Refused, waitForPreview } from './preview';
import { isNo, sight, type Asked } from './sight';
import { shopTime, steady } from '../phone/serverTime';
import { ran } from './useClock';
import { goesByItself, type OpenShop } from './whichShop';
import { withPage } from './withPage';
import { waitAfter } from '../phone/wait';

/** `ran`: how long this page is open. Only for what it counts up to a person. */
type Clock = Parameters<typeof live>[0]['clock'] & { ran?: () => number };
interface Options {
  addresses: Addresses;
  session: Session;
  now: NowStore;
  form: Form;
  onError?: (error: unknown) => void;
  clock?: Clock;
  request?: (url: string, init: RequestInit) => Promise<Response>;
  Socket?: Parameters<typeof live>[0]['Socket'];
  rpc?: Extract<Parameters<typeof backend>[0], { rpc: unknown }>['rpc'];
}

const ownClock: Clock = {
  now: () => Date.now(), steady, ran, server: shopTime,
  later: (ms, run) => { const t = setTimeout(() => void run(), ms); return () => clearTimeout(t); },
};
const LOOK_EVERY = 15000;
/** No preview counts longer than this. */
const PREVIEW = 600_000;
/** Which undos and restores were heard as saved: page.ops. A page needs the newest ones only. */
const OPS = 'ops';
const MOST_OPS = 100;
/** So long the page asks what became of a cut. After that nobody can tell. */
const CUT_PATIENCE = 600000;
/** What asks for values of the shop. A no to one of these is about all of them. */
const READS: ReadonlySet<string> = new Set(['readJob', 'findRecords', 'door']);
/** After so long without a no the next one is the first one again. Longer than the longest wait, else every no would be the first one. */
const CALM = 2 * LONGEST_WAIT;
const noRoom = () => new DOMException('This browser has no room', 'QuotaExceededError');
const status = (error: unknown) => (error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0);

export function openLine({ addresses, session, now, form, onError = () => undefined, clock = ownClock, request, rpc, Socket = WebSocket }: Options): Line {
  /** A ring goes out by itself too, and a no to it says as much as one to a question. */
  const onWakeError = (error: unknown) => { saidNo('wake', error, shop?.shopId); onError(error); };
  const place = { gate: addresses.gate, request, onWakeError };
  // A visitor who comes back within the life of the shop gets the same shop again.
  const kept = session.shop();
  const server = backend(rpc ? { ...place, rpc, session: who(kept) } : { ...place, url: addresses.url, publishableKey: addresses.key, session: who(kept) });
  // Every question to the shop and the door goes through the one gate, and so does every answer. A line that was left writes nothing into the page any
  // more, so it asks nothing either. A no counts also when it is late, and when nobody waits for this answer any more.
  const api = new Proxy(server, { get(of, name: keyof typeof server) {
    const ask = of[name] as (...args: unknown[]) => unknown;
    return name === 'enter' || name === 'stopWakes' ? ask : (...args: unknown[]) => {
      const here = shop?.shopId;
      const still = () => { if (closed) throw new LetGo(); };
      return inEpoch(now, async () => { still(); return ask(...args); }).catch((error: unknown) => { saidNo(name, error, here); throw error; }).finally(still);
    };
  } });
  let shop: GuestShop | null = null;
  const since = clock.ran ?? clock.now;
  /** When something was proven, for a person to read. The shop knows it better than this device. */
  const time = () => clock.server?.() ?? clock.now();
  /** Opened for this visitor, and not written down yet. */
  let made: GuestShop | undefined;
  let socket: ReturnType<typeof live> | undefined;
  let outbox: Awaited<ReturnType<typeof openOutbox>> | undefined;
  let closed = false;
  const waits = previews();
  let cancelLook: (() => void) | undefined;
  let failures = 0;
  /** How often in a row the shop said no to a question of an open line, and when the last time was. */
  let [noes, lastNo] = [0, -Infinity];
  let starts = 0;
  let cancel: (() => void) | undefined;

  const mine = () => now.set({ mine: session.mine() });
  /** All of it goes at once: what the page knows, what is on its way, and who waits for a preview. */
  const drop = (more: Partial<Now> = {}) => { waits.stop(new LetGo()); right.forget(); questions.drop(); now.set({ ...letGo(now.get()), ...more }); };
  const right = sight({ steady: clock.steady ?? clock.now, later: clock.later, hide() { socket?.letGo(); now.set(hidden(now.get())); } });
  const confirm = (asked?: Asked) => { if (right.confirm(asked) && !now.get().valuesShown) now.set({ valuesShown: true, refused: false }); };
  /** What the page knows goes into the store here and nowhere else, so nothing that came before the right was confirmed is shown. */
  const put = (page: Page) => now.set(withPage(now.get(), now.get().valuesShown ? page : emptied(page), form));
  const epoch = () => now.get().epoch;
  const head = () => now.get().page?.headRev ?? 0;
  /** What the page knows of the shop changes here, also while there is no line. */
  const turn = (run: (page: Page) => Page) => { const { page } = now.get(); if (socket) socket.change(run); else if (page) onPage(run(page)); };
  /** That an entry was proven, and when, is a fact of this phone. Its receipt is not, and goes with the right to see it. */
  function keepMarks() {
    const all = now.get();
    let changed = false;
    for (const entry of all.page ? all.mine : []) {
      const heard = elsewhere(all, entry) ? undefined : heardOf(all.page!, entry.id);
      if (heard && heard.version >= (entry.heard?.version ?? 0) && JSON.stringify(heard) !== JSON.stringify(entry.heard)) { session.know(entry.id, { heard }); changed = true; }
    }
    if (changed) mine();
    const ops = JSON.stringify([shop?.shopId, [...all.page?.ops ?? []].slice(-MOST_OPS)]);
    if (all.page?.ops.size && ops !== session.setting(OPS)) session.keepSetting(OPS, ops);
  }
  /** Each undo and each restore counts once, also after a restart. */
  function keptOps(shopId: string): [string, number][] {
    try { const [of, ops] = JSON.parse(session.setting(OPS)!) as [string, [string, number][]]; return of === shopId ? ops : []; } catch { return []; }
  }
  /** How often each entry went out. What was asked before that says nothing about it. */
  const sends = new Map<string, number>();
  /** How often an entry was disturbed. An answer to a question from before that is late. */
  const words = (id: string) => (now.get().page?.forAll ?? 0) + (now.get().page?.words.get(id) ?? 0) + (sends.get(id) ?? 0);
  /** How often the shop said of a number that it has no such entry: rule 18. What was asked or sent before that is about the one that it forgot. */
  const lives = new Map<string, number>();
  const lifeOf = (id: string) => lives.get(id) ?? 0;
  /** Entries that are on their way to the shop. It cannot say that it does not have one of those. */
  const onItsWay = new Map<string, number>();
  /** Nobody waits longer than this. What comes after it is a late word. */
  const inTime = <T,>(going: Promise<T>, late?: () => void) => new Promise<T>((yes, no) => {
    const stop = clock.later(ANSWER_IN, async () => { late?.(); no(Error('No answer in time')); });
    void going.then(yes, no).finally(stop);
  });
  /** The shop named this number, so it has the entry. What it says of it counts, and proves nothing unless it is an answer in time to a question. */
  function weigh(job: JobAnswer, at: number, late: boolean, past: boolean) {
    // It was asked or sent before the shop said that it has no such entry. What this person may see is true all the same.
    if (past) {
      // And the shop had it once, so it can be in the file already: a person decides if it goes again, also one who said yes before. An undo takes nothing back twice.
      const entry = entryOf(job.id);
      if (entry && entry.of === undefined && !entry.taken && !entry.gone) { learn(job.id, { it: 'missing', known: job.stateVersion }); mine(); }
      return turn((page) => under(page, job.rightsVersion));
    }
    learn(job.id, { it: 'answer' });
    mine();
    turn((page) => answer(page, job, { at, late, fits: fits(job, told(now.get())) }));
  }
  /** One question about one entry. Only here Saved and Undone can come from: docs/plan/CONTRACT.md, "Only an answer to read_job proves". */
  async function ask1(id: string): Promise<Said> {
    const [at, asked, heard, life] = [time(), right.asks(), words(id), lifeOf(id)];
    let over = false;
    const going = api.readJob(id, shop!.shopId).catch((error: unknown) => (error instanceof NoSuchJob ? null : readable(error))).then((job): Said => {
      // A device that slept can hear the answer before the clock.
      const undisturbed = !over && asked.at + ANSWER_IN > (clock.steady ?? clock.now)() && heard === words(id);
      if (!job) {
        if (undisturbed) lives.set(id, lifeOf(id) + 1);
        // What was heard of this number is over. The next job under it begins at its first version.
        if (undisturbed && (versionOf(id) || entryOf(id)?.taken)) { missing(id); mine(); turn((page) => forget(page, id)); }
        return { job, good: undisturbed };
      }
      const same = job.rightsVersion === (now.get().page?.rights || job.rightsVersion);
      const good = undisturbed && same && !right.since(asked) && job.stateVersion >= versionOf(id);
      if (!over && same) confirm(asked);
      weigh(job, at, !good, life !== lifeOf(id));
      // Nobody waits for it any more, and it can be from before the last answer. So the shop is asked again: rule 9.
      if (over) questions.must(id);
      return { job, good };
    });
    return inTime(going, () => { over = true; });
  }
  const questions = asker({
    steady: clock.steady ?? clock.now, later: clock.later, page: () => now.get().page, drawn: () => now.drawn().flatMap((id) => [id, ...now.get().mine.filter((e) => e.kind === 'undo' && e.of === id).map((e) => e.id)]),
    awake: () => !closed && !!shop && now.get().working && now.get().link !== 'ended' && !now.get().phone.offline && document.visibilityState !== 'hidden',
    onItsWay: (id) => onItsWay.has(id), taken: (id, must) => { const e = entryOf(id); return !!e?.taken || (must && !!e?.gone); }, ask: ask1,
    // A line that opens brings the right by itself. Only after a no nobody waits for that.
    rightAge() { const age = right.age(); return right.dark || age < Infinity || socket?.opening === false ? age : undefined; },
    onSilent: (silent) => now.set({ silent }),
  });
  /** Sends one job. What the shop answers to that names the number to follow, whenever it comes, and then the shop is asked about it. */
  async function sent(id: string, send: () => Promise<JobAnswer>) {
    for (const map of [sends, onItsWay]) map.set(id, (map.get(id) ?? 0) + 1);
    const arrived = () => { const left = onItsWay.get(id)! - 1; if (left) onItsWay.set(id, left); else onItsWay.delete(id); questions.pump(); };
    const life = lifeOf(id);
    let over = false;
    const going = send().catch(readable).then((job) => { weigh(job, time(), true, life !== lifeOf(id)); questions.must(job.id); return job; }).finally(() => { if (!over) arrived(); });
    return inTime(going, () => { over = true; arrived(); });
  }
  /** Something happened to an entry of this phone. It counts on this page also when there is no room to write it down. */
  function learn(id: string, what: Happened) { const entry = entryOf(id); if (entry) session.know(id, after(entry, what)); }
  const missing = (id: string) => learn(id, { it: 'missing', known: versionOf(id) });
  const count = () => now.set({ waiting: session.toGo(now.get().link === 'ended' ? '' : shop?.shopId) });
  /** The shop that takes entries now. */
  const taking = (): OpenShop | null => (!shop || now.get().link === 'ended' ? null : { shopId: shop.shopId, guest: session.joined() !== shop.shopId });
  /** Something that names a record or an entry is only asked of the shop it came from. */
  function inThisShop(shopId: string | undefined) {
    if (!shopId || taking()?.shopId !== shopId) throw Error('That shop has ended');
  }
  /** The newest version that anybody named of this job. 0: nobody did. */
  const versionOf = (id: string) => now.get().page?.book.get(id)?.version ?? 0;
  const entryOf = (id: string) => session.mine().find((e) => e.id === id);
  const later = (ms: number, run: () => void) => { cancel?.(); cancel = clock.later(ms, async () => run()); };

  let seq = 0;
  const onPage = (page: Page) => {
    const before = now.get().page;
    // Whoever named them, the picture or the database: what this person may see is another thing now. So all of it goes. What was asked for goes on.
    if (before?.rights && page.rights > before.rights) { right.forget(); now.set(hidden(now.get())); }
    // A line that has brought its picture says with each message that this person may see what is there.
    if (sure(page) && page.seq !== seq) confirm(); else right.look();
    seq = page.seq;
    put(page);
    // The machine named it, so the shop has it, also one that it said no to or did not find. That stays known when the next answer does not come.
    const named = now.get().mine.filter((e) => (!e.taken || e.refused || e.gone) && !elsewhere(now.get(), e) && page.book.has(e.id));
    for (const { id } of named) learn(id, { it: 'answer' });
    if (named.length) mine();
    keepMarks();
    // A new picture that does not name a forgotten entry is a reason for one question. Nothing else asks about it but a person: rule 9.
    if (sure(page) && page.forAll !== before?.forAll) for (const e of now.get().mine) if (e.gone && !elsewhere(now.get(), e)) questions.must(e.id);
    // The line is open, and its picture is missing from now on. That can take long, so the shop is asked about each Saved at once: rule 9.
    if (before && sure(before) && page.live && !sure(page)) for (const id of page.proofs.keys()) questions.must(id);
    questions.pump();
  };

  function onDoor(answer: DoorAnswer) {
    const { phone } = now.get();
    // The practice copy starts only after a tap. Until then the page says why no computer is free, and offers it.
    const said = answer.source === 'practice' ? { mode: 'cloud' as const, machine: 'wait' as const } : fromDoor(answer);
    // The door knows of the computer, but it is the computer itself that has to speak. Only "it is starting" is a reason to wait longer.
    const quietFrom = answer.source === 'aws' ? now.get().quietFrom ?? since() : answer.source === 'starting' ? since() : undefined;
    const link = answer.source === 'practice' ? (answer.reason === 'full' ? 'busy' : 'closed') : answer.source === 'old_app' ? 'old' : 'opening';
    // Only a door that opens says what this person may see. While it is shut nothing changes about that.
    const sees = answer.source === 'aws' ? answer.sees === 'everything' : now.get().sees;
    if (sees !== now.get().sees) { right.refuse(); now.set({ sees }); }
    now.set({ link, quietFrom, lostAt: undefined, phone: { ...said, offline: phone.offline } });
    if (link === 'busy') later(20000, open);
  }

  async function door() {
    try {
      const said = await api.door();
      failures = 0;
      return said;
    } catch (error) {
      // It asked for a shop that is over by now. That says nothing about this page.
      if (error instanceof LetGo) throw error;
      if (now.get().link !== 'ended') lost(isNo(status(error)));
      throw error;
    }
  }

  const lost = (refused = false) => now.set({ link: 'lost', refused, lostAt: now.get().lostAt ?? since() });

  /** The shop of this visitor is gone. What waited for it was never typed in. */
  function ended() {
    cancel?.();
    socket?.close();
    socket = undefined;
    if (shop) session.forgetShop(shop.shopId);
    drop({ page: null, link: 'ended', shop: false, askedAt: undefined });
    mine();
    outbox?.close();
    outbox = undefined;
    count();
  }

  /** The line ends, and what it knew goes on. That it ended can have hidden something, and it counts once: one that ended before hides nothing more. */
  function shut() {
    const had = socket?.close();
    socket = undefined;
    if (had && now.get().page) onPage(reconnect(now.get().page!));
    now.set({ link: 'opening', askedAt: now.get().page?.screen ? undefined : now.get().askedAt ?? since(), quietFrom: now.get().quietFrom ?? since() });
  }
  function open() {
    cancel?.();
    if (closed || !shop) return;
    shut();
    socket = live({ shopId: shop.shopId, known: now.get().page ?? undefined, door, Socket, clock, onPage, onDoor, onError });
    void api.wake().catch(() => undefined); // onWakeError already heard it
  }

  const leave = (shopId = '') => session.leaveOldShops(shopId, (e) => mayLeave(now.get(), e));
  async function start() {
    cancel?.();
    if (closed) return;
    const own = ++starts;
    let at = epoch();
    const over = () => closed || starts !== own || epoch() !== at;
    // A new try after a lost one stays "lost", so the page does not blink between the two.
    if (now.get().link !== 'lost') now.set({ link: 'opening', quietFrom: now.get().quietFrom ?? since(), askedAt: now.get().askedAt ?? since() });
    try {
      shop = session.shop();
      // The date here says that it is over, and that can be wrong. So the door says it, before anything of it goes or a new one is opened.
      const old = shop ? null : session.shop(true);
      if (old) {
        server.enter(old);
        const runs = await server.door().then(() => true, (error: unknown) => { if ([401, 410].includes(status(error))) return false; throw error; });
        if (over()) return;
        if (runs) shop = old; else session.forgetShop(old.shopId);
      }
      leave(shop?.shopId);
      mine();
      if (!shop) {
        made ??= await api.openGuestShop();
        if (over()) return;
        shop = made;
      }
      if (!session.keepShop(shop)) throw noRoom();
      made = undefined;
      leave(shop.shopId);
      api.enter(shop);
      // Nothing that was said about the shop before may stand beside this one.
      if (now.get().shopId !== shop.shopId) { drop({ page: null, failed: new Map() }); at = epoch(); }
      const own = (id: string) => session.mine().some((e) => e.id === id);
      const page = now.get().page ?? { ...initial(shop.shopId), ops: new Map(keptOps(shop.shopId)) };
      // The page can be one that was left for the practice copy, and the line of that time is gone. So nothing speaks for the right to see it yet.
      now.set({ shop: true, shopId: shop.shopId, mine: session.mine(), page: { ...seeded(page, session.mine().filter((e) => e.shopId === page.shopId)), own, live: false } });
      await openEntries(shop, over);
      if (over()) return;
      open();
      void sweep(shop.shopId);
    } catch (error) {
      if (over()) return;
      onError(error);
      lost();
      later(waitAfter(failures++), () => void start());
    }
  }

  /** Deletes the lines of shops that are over. Where an entry of such a shop is still in the list, all but that one goes: nobody would see the rest. */
  async function sweep(shopId: string) {
    for (const old of session.outboxes().filter((id) => id !== shopId)) {
      const left = new Set(session.mine().filter((e) => e.shopId === old).map((e) => e.id));
      await (left.size ? eraseRows(old, (id) => !id || !left.has(id)) : dropDatabase(outboxOf(old)).then(() => session.forgetOutbox(old))).catch(onError);
    }
  }

  async function openEntries({ shopId }: GuestShop, over: () => boolean) {
    outbox?.close();
    outbox = undefined;
    if (!session.keepOutbox(shopId)) throw noRoom();
    async function readOwn(id: string) {
      // The shop had it and does not find it any more. That is no reason to send it once more, and none to ask once more: a person decides.
      const job = entryOf(id)?.gone ? null : await questions.want(id);
      if (job) return job;
      if (entryOf(id)?.gone) throw new UnclearAnswer();
      throw new NoSuchJob();
    }
    const own = await openOutbox({
      shopId, onError, readJob: readOwn,
      // The machine can have named it while it waited here. Then it is there already, and is only asked about.
      // One that the shop had and forgot waits for a yes, also when that became known a moment ago.
      send: (job) => { const entry = entryOf(job.id); return entry?.taken || entry?.gone ? readOwn(job.id) : sent(job.id, () => api.addJob(job)); },
      onChange: () => { count(); void refused(); },
      mayGo(id) {
        const entry = entryOf(id);
        if (taking()?.shopId !== shopId || (entry && !entry.gone && !session.mark(id, after(entry, { it: 'goes' })))) return false;
        // One that waits for a yes does not go: `send` sees to that. What the person said of the old screen stays then.
        // From this moment on it does not wait on this phone any more, however long the answer takes.
        mine();
        count();
        return true;
      },
    });
    // The page went away while the database was opening, or its shop did.
    if (over()) return own.close();
    outbox = own;
    count();
    await refused();
    // A request can take long. The page is open before that.
    void goOn(shopId).catch(onError).then(() => { if (!closed && outbox === own) lookAgain(); });
  }

  /** A tab that was closed cannot send what it left. So each open one looks for that now and then. */
  function lookAgain(asking: ReadonlySet<string> = new Set()) {
    cancelLook?.();
    const here = outbox;
    cancelLook = clock.later(LOOK_EVERY, async () => {
      if (closed || !here || outbox !== here) return;
      // Nobody looks at it, so it keeps no database awake.
      if (document.visibilityState === 'hidden') return lookAgain(asking);
      const open = new Set(session.mine().filter((e) => e.of !== undefined && e.tried && !e.taken).map((e) => e.id));
      await goOn(shop!.shopId, asking).catch(onError);
      if (!closed && outbox === here) lookAgain(open);
    });
  }
  /** Everything of this shop that has no answer yet. `old` = the jobs without a form that had none at the last look either. Without it all of them are old. */
  async function goOn(shopId: string, old?: ReadonlySet<string>) {
    const here = outbox;
    // Entries that were written before there was a shop. The same job number goes with them.
    for (const entry of session.waiting()) {
      // An answer can take longer than the shop lives. The entries of the next one are the work of the next call.
      if (outbox !== here) return;
      // One that cannot go now stays on this phone, and does not hold up the next one.
      if (goesByItself(entry, taking()!)) await enqueue(entry).catch(onError);
      else if (entry.shopId) stopWaiting(entry);
    }
    // A page can die between any two of its notes. What was written and has no answer goes on from here, and the line knows what it had already.
    for (const entry of session.mine()) {
      if (outbox !== here) return;
      // What the shop forgot waits for a picture or a person: onPage(). Only an undo whose preview is over is asked about once more, and then it goes.
      if (entry.taken || entry.refused || entry.sample || (entry.gone && (entry.of === undefined || counts(entry))) || !(entry.tried ? entry.shopId === shopId : goesByItself(entry, taking()!))) continue;
      if (!entry.tried) await enqueue(entry).catch(onError);
      // Another tab can have asked for this one a moment ago. Then it is too early to say that the shop does not have it.
      else if (entry.of !== undefined) { if (!old || old.has(entry.id)) void settle(entry).catch(onError); }
      else void here?.askAgain(bodyOf(entry, shopId, session.deviceId)).catch(onError);
    }
  }

  async function refused() {
    const all = (await outbox?.failed()) ?? [];
    const failed = new Map(all.flatMap(({ job, reason }) => (job && typeof job === 'object' && 'id' in job ? [[String(job.id), reason] as const] : [])));
    // A clear no: from here on we know that the shop does not have it, also when its line is gone. One that the shop has named since had an earlier send.
    for (const [id, reason] of failed) if (reason !== UNKNOWN && session.mine().some((e) => e.id === id && !e.refused && !e.gone && !e.taken)) { learn(id, { it: 'no', known: versionOf(id) }); turn((page) => forget(page, id)); }
    now.set({ failed });
    mine();
    count();
  }

  async function enqueue(entry: Mine) {
    if (!outbox || !shop) return;
    // Before it goes, this browser knows which shop it goes to. After that no other shop gets it.
    if (!session.mark(entry.id, { shopId: shop.shopId })) throw noRoom();
    mine();
    await outbox.enqueue(bodyOf(entry, shop.shopId, session.deviceId));
    stopWaiting(entry);
  }

  /** It has left for its shop, or its shop has ended. The list of last entries still shows it. */
  function stopWaiting(entry: Mine) {
    session.sent(entry.id);
    count();
  }

  /**
   * A no that is about more than the one question. This shop is over, or this session is: that says nothing against what was proven before, and nothing about
   * what is on its way. Or this person may not see it: then a new line has to say that they may again.
   */
  function saidNo(name: string, error: unknown, shopId: string | undefined) {
    if (closed || !shop || shop.shopId !== shopId || now.get().link === 'ended') return;
    const is = status(error);
    if (is === 401 || is === 410) return ended();
    if (!READS.has(name) || !isNo(is)) return;
    right.refuse();
    now.set({ refused: true });
    // The line that asked at the door comes back by itself. But this can be the no to an earlier line, and another one is open by now.
    if (!socket || (name === 'door' && socket.opening)) return;
    // A new line can bring the values back, and then the same question and the same no come again. So after each no in a row the next line waits longer.
    const at = (clock.steady ?? clock.now)();
    if (at - lastNo > CALM) noes = 0;
    lastNo = at;
    shut();
    if (noes++) later(waitAfter(noes - 2), open); else open();
  }
  /** Can its preview still count? Both times are of this device, so it does not matter how wrong they are. A date that somebody set since then holds nothing longer. */
  const counts = ({ until }: Mine) => { const left = until! - clock.now(); return left > 0 && left <= PREVIEW; };
  /** What became of a job that went out without the form and got no answer. */
  async function settle(entry: Mine, person = false) {
    // The first request for an undo can still be on its way, so its number lives as long as its preview does.
    if (!(await questions.want(entry.id, person)) && !counts(entry)) notThere(entry.id);
  }
  /** It has no words of a person, so nothing of it stays. */
  function notThere(id: string) { session.drop(id); mine(); }

  /** The shop heard it and will not do it. */
  const clearNo = (error: unknown) => !(error instanceof UnclearAnswer) && !!permanentReason(error);
  /** A job without the form goes out, for the first time or once more. */
  async function wish(entry: Mine, run: () => Promise<JobAnswer>): Promise<JobAnswer> {
    if (!session.remember({ ...entry, ...NEW, tried: true }, (e) => mayLeave(now.get(), e))) throw noRoom();
    mine();
    try { return await sent(entry.id, run); } catch (error) {
      // After a clear no the next try is a new one.
      if (clearNo(error)) notThere(entry.id);
      throw error;
    }
  }
  /** False: the book went on, or this preview is over. Then the person has to see another one first. */
  const undone = (going: Promise<unknown>) => going.then(() => true, (error: unknown) => { if (!['new_head', 'new_preview'].includes(refusedPreview((error as { details?: unknown } | null)?.details))) throw error; return false; });
  const takeBack = (id: string, { of, preview }: Pick<Mine, 'of' | 'preview'>) => api.requestUndo(id, preview!).catch(notSaved(of!));

  /**
   * A job that this page asked for without the form. It is remembered under its own number before it goes.
   * The same wish again, after an answer that was lost, is the same number: the shop is asked about it before it goes once more.
   */
  async function asked(kind: Mine['kind'], of: string, run: (id: string) => Promise<JobAnswer>, from?: Partial<Mine>, may: () => void = () => undefined): Promise<string> {
    const here = shop!.shopId;
    // What was taken back in the meantime is not taken back a second time. A page that cannot tell knows nothing of it. Then the shop is asked below.
    const over = (id: string) => { const job = jobOf(now.get(), id); return isOver(now.get(), id) && !['unsure', ...(kind === 'undo' ? ['saved'] : [])].includes(job!.state); };
    const before = session.mine().find((e) => e.kind === kind && e.of === of && e.shopId === here && e.tried && !over(e.id));
    let job = before ? await questions.want(before.id, true) : null;
    // That one had its answer and is over, so this is a new wish.
    const ended = !!before?.taken && !!job && settled(job) && !(job.state === 'saved' && kind === 'undo');
    if (ended) job = null;
    // A yes to another preview is another request. The first one can still arrive, so it keeps its own number.
    const id = before && !ended && before.preview === from?.preview ? before.id : crypto.randomUUID();
    if (!job) {
      may();
      inThisShop(here);
      job = await wish({ formId: form.id, formVersion: form.version, values: {}, send: {}, ...from, id, kind, of, shopId: here }, () => run(id));
    }
    // Also the number of an earlier yes, when that one was on its way all the time.
    return job.id;
  }

  /** Sends one yes of the desk under its own number, and writes down what the shop said to it. */
  async function ours(q: Question, run: (id: string) => Promise<JobAnswer>, from?: Partial<Mine>) {
    if (stands(q, now.get()) !== 'yes') return;
    inThisShop(q.shopId);
    const id = yes(now, q);
    try {
      // The same yes went out before and had no answer. So the shop is asked about it first.
      const job = entryOf(id) ? await questions.want(id, true) : null;
      // Meanwhile something can have changed.
      if (!job && stands(q, now.get()) !== 'yes') return void tell(now, id, { said: 'unknown' });
      if (!job) await wish({ formId: form.id, formVersion: form.version, values: {}, send: {}, ...from, id, kind: q.kind as 'undo' | 'restore', of: q.kind === 'undo' ? q.jobId! : q.target, shopId: q.shopId }, () => run(id));
      tell(now, id, { said: 'accepted' });
    } catch (error) {
      tell(now, id, { said: clearNo(error) ? 'refused' : 'unknown' });
      throw error;
    }
  }

  /** Only the newest cut moves the lamp on the page. */
  function lamp(id: string, cut: CutStatus['state'] | undefined) {
    if (now.get().link !== 'ended' && now.get().asks?.findLast((a) => a.q.kind === 'cut')?.id === id) now.set({ cut });
  }
  /** Asks the gate about one cut until it names an end. */
  async function followCut(id: string, cutId: string, since = (clock.steady ?? clock.now)()): Promise<void> {
    const said = () => (closed ? undefined : now.get().asks?.find((a) => a.id === id)?.said);
    if (!said()) return;
    try {
      const { state } = await api.cutStatus(cutId);
      if (!said()) return;
      // That the power stopped stays true, whatever comes after it.
      const stopped = said() === 'proven';
      lamp(id, state === 'failed' && stopped ? undefined : state);
      if (state !== 'asked' && !stopped) tell(now, id, { said: state === 'failed' ? 'refused' : 'proven' });
      if (state === 'ready' || state === 'failed') return;
      if ((clock.steady ?? clock.now)() - since > CUT_PATIENCE) throw Error('Nobody says what became of the cut');
      clock.later(700, () => followCut(id, cutId, since));
    } catch (error) {
      if (error instanceof LetGo || !said()) return;
      if (said() !== 'proven') tell(now, id, { said: 'unknown' });
      lamp(id, undefined);
      onError(error);
    }
  }

  async function ask(jobId: string, yes = false) {
    const entry = entryOf(jobId);
    inThisShop(entry?.shopId);
    if (entry!.kind === 'undo' && entry!.preview) {
      // The person said yes to this preview. When the shop does not have that yes, it goes once more under its own number.
      if (!(await questions.want(jobId, true))) await undone(wish(entry!, () => takeBack(jobId, entry!)));
      return;
    }
    if (entry!.of !== undefined) return settle(entry!, true);
    // The shop had it and forgot it. Only the answer to the question if it may be typed twice lets it go: not a look at it, and not a page that did not know it yet.
    if (entry!.gone && !yes) return;
    // From here on it can go out again, so nobody says any more that the shop does not have it.
    if (!session.mark(jobId, after(entry!, { it: 'retry', known: versionOf(jobId) }))) throw noRoom();
    // An answer to a question from before this says nothing about what goes out now, and its versions are over.
    sends.set(jobId, (sends.get(jobId) ?? 0) + 1);
    mine();
    turn((page) => forget(page, jobId));
    questions.soon(jobId);
    await outbox?.askAgain(bodyOf(entry!, entry!.shopId!, session.deviceId), true);
  }

  /** The shop says of an entry that it is not saved any more. So what became of it has to be asked. */
  const notSaved = (id: string) => (error: unknown): never => {
    if (error && typeof error === 'object' && 'details' in error && error.details === 'not_saved') { turn((page) => disturbed(page, id)); questions.pump(); }
    throw error;
  };

  async function readNow(jobId: string) {
    const entry = entryOf(jobId);
    inThisShop(entry ? entry.shopId : shop?.shopId);
    return !!(await questions.want(jobId, true));
  }

  /** What goes has to be the one record that this entry made, and its receipt names it. */
  function takes(preview: UndoPreview) {
    const receipt = savedBy(now.get(), jobOf(now.get(), preview.targetJobId));
    if (!receipt || !previewFits(preview, receipt, form)) throw Error('Wrong preview');
  }

  const network = (said?: Event) => {
    const offline = said ? said.type === 'offline' : !navigator.onLine;
    now.set({ phone: { ...now.get().phone, offline } });
    if (offline) turn(doubtful); else socket?.back();
  };
  window.addEventListener('online', network);
  window.addEventListener('offline', network);
  // It can have come back while this page had no line, and then nobody heard of it.
  network();
  const look = () => { if (document.visibilityState === 'visible') right.look(); questions.pump(); };
  document.addEventListener('visibilitychange', look);
  const unsee = now.subscribe(questions.pump);
  void start();

  return {
    async send(entry) {
      const here = taking();
      if (outbox && here && goesByItself(entry, here)) return enqueue(entry);
      if (entry.shopId && entry.shopId === now.get().shopId && !here) return stopWaiting(entry);
      if (!session.wait(entry)) throw noRoom();
      count();
    },
    async cut(q) {
      if (stands(q, now.get()) !== 'yes') return;
      inThisShop(q.shopId);
      const id = yes(now, q);
      now.set({ cut: 'asked' });
      const when = q.target as When;
      try {
        // Only a moment of an entry needs the entry.
        const { cutId } = await api.cut(when, when === 'now' ? undefined : q.jobId);
        if (tell(now, id, { said: 'accepted', cutId })) await followCut(id, cutId);
      } catch (error) {
        if (error instanceof LetGo) return;
        const no = !!permanentReason(error);
        if (tell(now, id, { said: no ? 'refused' : 'unknown' })) lamp(id, no ? 'failed' : undefined);
        onError(error);
      }
    },
    async lookAgain(id) {
      const one = now.get().asks?.find((a) => a.id === id);
      if (!one) return;
      const { q, cutId, said } = one;
      inThisShop(q.shopId);
      if (q.kind !== 'cut') {
        const entry = entryOf(id);
        let no = false;
        // An undo that the shop forgot goes once more under its own number: docs/plan/CONTRACT.md, rule 18. A copy to put back never does.
        if (!(await questions.want(id, true)) && q.kind === 'undo' && entry?.preview) no = await wish(entry, () => takeBack(id, entry)).then(() => false, (error: unknown) => { if (clearNo(error)) return true; throw error; });
        // That the shop does not have it is no no: the first request can be slow, and come after this.
        tell(now, id, { said: jobOf(now.get(), id) ? 'accepted' : no ? 'refused' : 'unknown' });
        return;
      }
      if (said === 'unknown' && cutId) { tell(now, id, { said: 'accepted' }); return followCut(id, cutId); }
      const key = q.jobId && savedBy(now.get(), jobOf(now.get(), q.jobId))?.changedRowKey;
      if (!key || inFile(now.get(), form, q.jobId!)) return void socket?.send({ t: 'need_snapshot' });
      const [at, asked] = [head(), right.asks()];
      const row = (await api.findRecords(form.id, key)).find((r) => r.key === key);
      // The book went on meanwhile, or nobody can say if this person may still see it.
      if (row && at === head() && !right.since(asked)) tell(now, id, { row: { key, rev: row.rev, head: at } });
    },
    async takeKeyboard() { inThisShop(shop?.shopId); await asked('desk', '', api.takeKeyboard); },
    giveKeyboard() {
      const { keyboard } = socket?.page ?? {};
      if (keyboard?.holder === 'person' && keyboard.mine) socket?.send({ t: 'give_keyboard', jobId: keyboard.jobId, lease: keyboard.lease });
    },
    press: (key) => void socket?.press(key),
    async find(formId, query) {
      inThisShop(shop?.shopId);
      const asked = right.asks();
      const rows = await api.findRecords(formId, query).catch((error: { details?: unknown }) => {
        const says = ({ search_too_wide: 'findWide', answer_too_large: 'findLarge' } as const)[String(error.details)];
        throw says ? new Refused(says) : error;
      });
      // Nobody says in it under which rights it was read. So it counts only while nothing was refused since, and it confirms nothing.
      if (right.since(asked) || !now.get().valuesShown) throw new LetGo();
      return rows;
    },
    async previewUndo(jobId, signal, shopId) {
      const here = shopId ?? entryOf(jobId)?.shopId;
      inThisShop(here);
      const ask = async () => {
        const [at, asked] = [head(), right.asks()];
        const preview = await api.previewUndo(jobId, at).catch(notSaved(jobId));
        // The book went on meanwhile, so this one is of a book that is over. Or nobody can say if this person may still see it.
        if (!preview || at !== head() || right.since(asked) || !now.get().valuesShown) return null;
        takes(preview);
        return preview;
      };
      return waits.of(jobId, (end) => waitForPreview({ ask, ring: () => api.wake(), clock: { now: clock.steady ?? clock.now, later: clock.later }, signal: end }), signal);
    },
    async undo(preview, q) {
      inThisShop(q?.shopId ?? entryOf(preview.targetJobId)?.shopId);
      takes(preview);
      // The person read what goes in one version of the book. In a newer one it can be something else.
      const still = () => { if (head() !== preview.expectedHead) throw Error('The book went on after this preview'); };
      const from = { goneRow: preview.gone.find((r) => r.file === form.file)?.key, preview: preview.previewId, until: clock.now() + PREVIEW };
      if (q) return undone(ours(q, (id) => takeBack(id, { ...from, of: preview.targetJobId }), from));
      return undone(asked('undo', preview.targetJobId, (id) => takeBack(id, { ...from, of: preview.targetJobId }), from, still));
    },
    restore: (q) => ours(q, (id) => api.restoreCopy(id, Number(q.target), q.head)),
    ask,
    look: () => void socket?.send({ t: 'need_snapshot' }),
    read: readNow,
    again() {
      failures = 0;
      if (now.get().link === 'ended') { shop = null; outbox?.close(); outbox = undefined; drop({ page: null, shopId: undefined, failed: new Map() }); }
      // Only a start that came to its end has a shop on the page and a way out for its entries. One that found no room has neither.
      if (outbox) open(); else void start();
    },
    close() {
      closed = true;
      waits.stop(new LetGo());
      cancel?.();
      cancelLook?.();
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
      document.removeEventListener('visibilitychange', look);
      right.forget();
      questions.close();
      unsee();
      api.stopWakes();
      socket?.close();
      outbox?.close();
      // What still runs here sees by this that its line is over, and writes nothing more.
      outbox = undefined;
    },
  };
}

const who = (shop: GuestShop | null) => (shop ? { contract: CONTRACT_VERSION, shopId: shop.shopId, guestCredential: shop.guestCredential } : undefined);

/** The guest shop has never moved to another computer, so its place is still the first one. The contract has no call that says so. */
const FIRST_PLACE = 1;

function bodyOf(entry: Mine, shopId: string, deviceId: string): CloudJob {
  const { id, kind, formId, formVersion, send: values } = entry;
  // Anything else has no form. As a form it would be an empty customer.
  if (kind !== 'add' && kind !== 'edit') throw Error('Only an entry goes out as a form');
  const base = { id, deviceId, shopId, placeVersion: FIRST_PLACE, place: 'cloud' as const, formId, formVersion, values };
  return entry.row ? { ...base, kind: 'edit', editsRow: entry.row } : { ...base, kind: 'add' };
}
