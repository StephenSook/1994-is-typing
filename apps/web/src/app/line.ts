// The line to the old computer: the visitor's shop, the door, the socket and the entries that go out.
// Loaded after the first screen. It writes what it hears into the one store and invents nothing.
import { CONTRACT_VERSION, type CloudJob, type DoorAnswer, type Form, type GuestShop, type JobAnswer, type JobInSnapshot, type UndoPreview } from '@1994/contract';
import { backend } from '../phone/backend';
import { ANSWER_IN } from '../phone/clocks';
import { live } from '../phone/live';
import { answer, forget, initial, saysNew } from '../phone/store';
import { eraseRows, openOutbox } from '../phone/outbox';
import { fromDoor } from '../phone/door';
import type { Page } from '../phone/store';
import { NoSuchJob, UnclearAnswer } from '../phone/answer';
import { previewFits } from '../phone/match';
import { permanentReason } from '../phone/delivery';
import { outboxOf, UNKNOWN, type Addresses, type Mine, type Session } from '../session';
import { dropDatabase } from './forget';
import { after, type Happened, NEW } from './job';
import { doubtOf, markOf, tornAt } from './mark';
import { bare, hidden, inEpoch, jobOf, letGo, LetGo, savedBy, settled, versionOf, type Line, type Now, type NowStore } from './now';
import { previews, Refused, waitForPreview } from './preview';
import { stands } from './seen';
import { isNo, sight, type Asked } from './sight';
import { steady } from './useClock';
import { goesByItself, type OpenShop } from './whichShop';
import { withPage } from './withPage';
import { waitAfter } from '../phone/wait';

type Clock = Parameters<typeof live>[0]['clock'];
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
  now: Date.now, steady,
  later: (ms, run) => { const t = setTimeout(() => void run(), ms); return () => clearTimeout(t); },
};
const LOOK_EVERY = 15000;
const CUT_ENDS = new Set(['ready', 'failed']);
/** What this page sent and has no answer to yet, by the number of the job. It goes on when the line that sent it is closed, so the next line has to know of it. */
const onItsWay = new Map<string, Promise<unknown>>();
/** What asks for values of the shop. A no to one of these is about all of them. */
const READS: ReadonlySet<string> = new Set(['readJob', 'findRecords', 'door']);
const SENDS: ReadonlySet<string> = new Set(['addJob', 'requestUndo', 'restoreCopy', 'takeKeyboard']);
const noRoom = () => new DOMException('This browser has no room', 'QuotaExceededError');
const status = (error: unknown) => (error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0);

export function openLine({ addresses, session, now, form, onError = () => undefined, clock = ownClock, request, rpc, Socket = WebSocket }: Options): Line {
  const place = { gate: addresses.gate, request, onWakeError: onError };
  // A visitor who comes back within the life of the shop gets the same shop again.
  const kept = session.shop();
  const server = backend(rpc ? { ...place, rpc, session: who(kept) } : { ...place, url: addresses.url, publishableKey: addresses.key, session: who(kept) });
  /** When each answer was asked for. It can lie in the line to the shop for a while before the page hears of it. */
  const bornIn = new WeakMap<object, number>();
  /** How many words about its entry had come in when each question went out. */
  const heardAt = new WeakMap<object, number>();
  // Every question to the shop and the door goes through the one gate, and so does every answer.
  const api = new Proxy(server, { get(of, name: keyof typeof server) {
    const ask = of[name] as (...args: unknown[]) => unknown;
    return name === 'enter' || name === 'stopWakes' ? ask : async (...args: unknown[]) => {
      const id = args[0] && typeof args[0] === 'object' && 'id' in args[0] ? String(args[0].id) : String(args[0]);
      const here = shop?.shopId;
      let heard = 0;
      // A line that was left writes nothing into the page any more. So it asks nothing either, or it would ask for ever.
      const still = () => { if (closed) throw new LetGo(); };
      const said = await inEpoch(now, async () => {
        still();
        // The shop cannot say that it does not have a job that is still on its way there.
        if (name === 'readJob' && onItsWay.has(id)) {
          const began = epoch();
          await onItsWay.get(id)!.catch(() => undefined);
          if (epoch() !== began || closed || !now.get().working) throw new LetGo();
        }
        heard = words(id);
        // A no counts also when it is late, and when nobody waits for this answer any more.
        const going = Promise.resolve(ask(...args)).catch((error: unknown) => { saidNo(name, error, here); throw error; });
        if (name === 'readJob') {
          const at = epoch();
          return new Promise((yes, no) => {
            let over = false;
            const stop = clock.later(ANSWER_IN, async () => { over = true; no(Error('No answer in time')); });
            // What comes in after that is a late word.
            void going.then((job) => { if (over && !closed && at === epoch()) lateAnswer(id, job as JobAnswer); yes(job); }, no).finally(stop);
          });
        }
        if (!SENDS.has(name)) return going;
        onItsWay.set(id, going);
        return going.finally(() => { if (onItsWay.get(id) === going) onItsWay.delete(id); });
      }).finally(still).catch((error) => { if (error instanceof NoSuchJob) heardAt.set(error, heard); throw error; });
      if (said && typeof said === 'object') { bornIn.set(said, epoch()); heardAt.set(said, heard); }
      return said;
    };
  } });
  let shop: GuestShop | null = null;
  /** Opened for this visitor, and not written down yet. */
  let made: GuestShop | undefined;
  let socket: ReturnType<typeof live> | undefined;
  let outbox: Awaited<ReturnType<typeof openOutbox>> | undefined;
  let closed = false;
  const waits = previews();
  let cancelLook: (() => void) | undefined;
  let failures = 0;
  let starts = 0;
  let cancel: (() => void) | undefined;

  const mine = () => now.set({ mine: session.mine() });
  /** All of it goes at once: what the page knows, what is on its way, and who waits for a preview. */
  const drop = (more: Partial<Now> = {}) => { waits.stop(new LetGo()); right.forget(); now.set({ ...letGo(now.get()), ...more }); };
  const right = sight({ steady: clock.steady ?? clock.now, later: clock.later, hide() { socket?.letGo((id) => !!entryOf(id)); now.set(hidden(now.get())); } });
  const confirm = (asked?: Asked) => { if (right.confirm(asked) && !now.get().valuesShown) now.set({ valuesShown: true }); };
  /** What the page knows goes into the store here and nowhere else, so nothing that came before the right was confirmed is shown. */
  const put = (page: Page) => now.set(withPage(now.get(), now.get().valuesShown ? page : bare(page, now.get()), form));
  const epoch = () => now.get().epoch;
  const answered = (job: JobAnswer) => {
    if (bornIn.get(job) !== epoch()) return;
    learn(job.id, { it: 'answer' });
    mine();
    weigh(job);
    keepMarks();
  };
  const weigh = (job: JobAnswer, late?: boolean) => { if (socket) socket.answer(job, late); else onPage(answer(now.get().page ?? initial(shop!.shopId), job, late)); };
  /** That an entry was proven is a fact of this phone. Its receipt is not, and goes with the right to see it. */
  function keepMarks() {
    const all = now.get();
    let changed = false;
    for (const entry of all.mine) {
      const marks = { proven: markOf(all, entry, clock.now()), doubt: doubtOf(all, entry), torn: tornAt(all, entry) };
      if (marks.proven !== entry.proven || marks.doubt !== entry.doubt || marks.torn !== entry.torn) { session.know(entry.id, marks); changed = true; }
    }
    if (changed) mine();
  }
  const head = () => now.get().page?.headRev ?? 0;
  /** How many answers about an entry counted. */
  const answers = new Map<string, number>();
  const counted = (id: string) => answers.set(id, (answers.get(id) ?? 0) + 1);
  /** How many words about an entry came in, whoever said them. */
  const words = (id: string) => (now.get().page?.forAll ?? 0) + (now.get().page?.words.get(id) ?? 0) + (answers.get(id) ?? 0);
  /** A good answer that was on its way while the book changed can be out of date, and so can one that was asked for before the last doubt. Then the database is asked again. */
  const fresh = async (id: string, ask: () => Promise<JobAnswer>) => await once(id, ask) ?? read(id);
  /** One question about each entry is on its way, and never two. Whoever needs a newer answer than that one gets shares the one that goes out after it. */
  const asking = new Map<string, { at: number; heard: number; question: Promise<JobAnswer | undefined>; answer: Promise<JobAnswer>; next?: Promise<JobAnswer> }>();
  function read(id: string, shopId?: string): Promise<JobAnswer> {
    const here = shop?.shopId;
    const mine = () => { const going = asking.get(id); return going?.at === epoch() ? going : undefined; };
    // This runs when the question before is over. So one that is on its way then is new enough for everybody here.
    const again = () => { if (here !== shop?.shopId) throw new LetGo(); return mine()?.answer ?? read(id, shopId); };
    const going = mine();
    // Nobody said anything since that one went out, so its answer is as good as a new one.
    if (going?.heard === words(id)) return going.answer;
    if (going) return going.next ??= going.question.then(again, again);
    const heard = words(id);
    const question = once(id, () => api.readJob(id, shopId), true);
    const over = () => { if (asking.get(id)?.question === question) asking.delete(id); };
    question.then(over, over);
    const answer = question.then((job) => job ?? again());
    asking.set(id, { at: epoch(), heard, question, answer });
    return answer;
  }
  /** It is no proof. But when it holds something new, the shop named this number, so it has the entry. */
  function lateAnswer(id: string, job: JobAnswer) {
    const { page } = now.get();
    if (!page || (job.rightsVersion >= page.rights && saysNew(page, job, job.state))) { learn(id, { it: 'answer' }); mine(); }
    weigh(job, true);
  }
  /** One question or one send. Only what a question brings says that this person may see it. Nothing: what came back is no proof, and somebody has to ask again. */
  async function once(id: string, ask: () => Promise<JobAnswer>, reads?: boolean): Promise<JobAnswer | undefined> {
    const before = head();
    const asked = right.asks();
    const job = await ask().catch((error: unknown) => { if (!(error instanceof NoSuchJob)) throw error; return error; });
    // Somebody said something newer meanwhile, so this can be from before it. It proves nothing. A clear no to the call itself is no such
    // answer: that one is thrown, and it counts.
    if (heardAt.get(job) !== words(id) || right.since(asked)) {
      if (job instanceof NoSuchJob) return undefined;
      lateAnswer(id, job);
      return undefined;
    }
    if (job instanceof NoSuchJob) {
      if (reads) confirm(asked);
      counted(id);
      // What was heard of this number is over, also that two things were said about it. The next job under it begins at its first version.
      const { page } = now.get();
      const since = Math.max(versionOf(now.get(), id), entryOf(id)?.since ?? 0);
      if (since && entryOf(id)) session.know(id, { ended: true, torn: undefined, since });
      mine();
      if (socket) socket.forget(id); else if (page) now.set({ page: forget(page, id) });
      throw job;
    }
    // It was written for what this person could see before. So it says nothing now, and somebody asks again.
    if (job.rightsVersion < (now.get().page?.rights ?? 0)) throw new UnclearAnswer();
    // Under higher rights than the page knows it confirms nothing: first everything from before goes.
    if (reads && job.rightsVersion === (now.get().page?.rights || job.rightsVersion)) confirm(asked);
    if (job.state === 'saved' && before !== head()) return undefined;
    counted(id);
    return job;
  }
  /** Sends one job. When the shop has answered it once, trouble with the next question is no answer to the send. */
  async function sent(id: string, send: () => Promise<JobAnswer>) {
    let had = false;
    try { return await fresh(id, async () => { const job = await send(); had = true; return job; }); } catch (error) {
      throw had && !(error instanceof LetGo) ? new UnclearAnswer() : error;
    }
  }
  /** Something happened to an entry of this phone. It counts on this page also when there is no room to write it down. */
  function learn(id: string, what: Happened) { const entry = entryOf(id); if (entry) session.know(id, after(entry, what)); }
  const missing = (id: string) => learn(id, { it: 'missing', known: versionOf(now.get(), id) });
  const count = () => now.set({ waiting: session.toGo(now.get().link === 'ended' ? '' : shop?.shopId) });
  /** The shop that takes entries now. */
  const taking = (): OpenShop | null => (!shop || now.get().link === 'ended' ? null : { shopId: shop.shopId, guest: session.joined() !== shop.shopId });
  /** Something that names a record or an entry is only asked of the shop it came from. */
  function inThisShop(shopId: string | undefined) {
    if (!shopId || taking()?.shopId !== shopId) throw Error('That shop has ended');
  }
  const entryOf = (id: string) => session.mine().find((e) => e.id === id);
  const later = (ms: number, run: () => void) => { cancel?.(); cancel = clock.later(ms, async () => run()); };

  /** This line has brought its picture, and then each of its messages says that this person may see what is there. */
  let pictured = false;
  let seq = 0;
  const onPage = (page: Page) => {
    const before = now.get().page;
    // Whoever named it, the picture or the database: what this person may see is another thing now. So all of it goes. What was asked for goes on.
    // A picture is already what they may see now. An answer under higher rights is only a hint, and the line opens again.
    if (before?.rights && page.rights > before.rights) { if (page.needSnapshot) right.refuse(); else { right.forget(); now.set(hidden(now.get())); } }
    pictured = !!page.seq && (pictured || !page.needSnapshot);
    if (pictured && page.seq !== seq) confirm();
    seq = page.seq;
    put(page);
    // The shop has one that it said no to. An earlier send of it was only slow. So nobody says any longer that it is not there.
    let more = false;
    for (const { id, refused, gone, taken, since = 0 } of now.get().mine) {
      // A new picture still has one that the database did not find. The page does not show it, because only the database can end that doubt. So it is asked again.
      if (gone) { if (!page.needSnapshot && page.jobs.has(id) && (!before || before.needSnapshot)) void readNow(id).catch(onError); continue; }
      const job = jobOf(now.get(), id);
      if (!job) continue;
      if (refused) { if (!before?.jobs.has(id)) void ask(id).catch(onError); continue; }
      if (page.needSnapshot) continue;
      // The machine named it, so the shop has it. That stays known also when the next answer does not come.
      if (!taken && job.stateVersion > since) { learn(id, { it: 'answer' }); more = true; }
    }
    if (more) mine();
    keepMarks();
  };

  function onDoor(answer: DoorAnswer) {
    const { phone } = now.get();
    // The practice copy starts only after a tap. Until then the page says why no computer is free, and offers it.
    const said = answer.source === 'practice' ? { mode: 'cloud' as const, machine: 'wait' as const } : fromDoor(answer);
    // The door knows of the computer, but it is the computer itself that has to speak. Only "it is starting" is a reason to wait longer.
    const quietFrom = answer.source === 'aws' ? now.get().quietFrom ?? clock.now() : answer.source === 'starting' ? clock.now() : undefined;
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
      if (now.get().link !== 'ended') lost();
      throw error;
    }
  }

  const lost = () => now.set({ link: 'lost', lostAt: now.get().lostAt ?? clock.now() });

  /** The shop of this visitor is gone. What waited for it was never typed in. */
  function ended() {
    socket?.close();
    socket = undefined;
    if (shop) session.forgetShop(shop.shopId);
    drop({ page: null, link: 'ended', shop: false, askedAt: undefined });
    mine();
    outbox?.close();
    outbox = undefined;
    count();
  }

  function open() {
    if (closed || !shop) return;
    socket?.close();
    now.set({ link: 'opening', askedAt: now.get().page?.screen ? undefined : now.get().askedAt ?? clock.now(), quietFrom: now.get().quietFrom ?? clock.now() });
    socket = live({ shopId: shop.shopId, known: now.get().page ?? undefined, door, Socket, clock, onPage, onDoor, onError });
    void api.wake().catch(() => undefined); // onWakeError already heard it
  }

  async function start() {
    if (closed) return;
    const own = ++starts;
    let at = epoch();
    const over = () => closed || starts !== own || epoch() !== at;
    // A new try after a lost one stays "lost", so the page does not blink between the two.
    if (now.get().link !== 'lost') now.set({ link: 'opening', quietFrom: now.get().quietFrom ?? clock.now(), askedAt: now.get().askedAt ?? clock.now() });
    try {
      shop = session.shop();
      session.leaveOldShops(shop?.shopId ?? '');
      mine();
      if (!shop) {
        made ??= await api.openGuestShop();
        if (over()) return;
        shop = made;
      }
      if (!session.keepShop(shop)) throw noRoom();
      made = undefined;
      session.leaveOldShops(shop.shopId);
      api.enter(shop);
      // Nothing that was said about the shop before may stand beside this one.
      if (now.get().shopId !== shop.shopId) { drop({ page: null, failed: new Map() }); at = epoch(); }
      now.set({ shop: true, shopId: shop.shopId, mine: session.mine() });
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
    if (!session.keepOutbox(shopId)) throw noRoom();
    async function readOwn(id: string) {
      try { return await read(id, shopId); } catch (error) {
        // The shop had it and does not find it any more. That is no reason to send it once more: a person decides.
        if (!(error instanceof NoSuchJob) || !entryOf(id)?.taken) throw error;
        missing(id);
        mine();
        throw new UnclearAnswer();
      }
    }
    const own = await openOutbox({
      shopId, onError, readJob: readOwn,
      // The machine can have named it while it waited here. Then it is there already, and is only asked about.
      send: (job) => (entryOf(job.id)?.taken ? readOwn(job.id) : sent(job.id, () => api.addJob(job))),
      onChange: (_, answer) => { if (answer) answered(answer); count(); void refused(); },
      mayGo(id) {
        const entry = entryOf(id);
        if (taking()?.shopId !== shopId || (entry && !session.mark(id, after(entry, { it: 'goes' })))) return false;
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
      // The machine names one that the database did not find, and the question about it got no answer. So it is asked again.
      if (entry.gone && socket?.page.jobs.has(entry.id)) void readNow(entry.id).catch(onError);
      if (entry.taken || entry.refused || entry.sample || !(entry.tried ? entry.shopId === shopId : goesByItself(entry, taking()!))) continue;
      if (!entry.tried) await enqueue(entry).catch(onError);
      // Another tab can have asked for this one a moment ago. Then it is too early to say that the shop does not have it.
      else if (entry.of !== undefined) { if (!old || old.has(entry.id)) void settle(entry).catch(onError); }
      else void here?.askAgain(bodyOf(entry, shopId, session.deviceId)).catch(onError);
    }
  }

  async function refused() {
    const all = (await outbox?.failed()) ?? [];
    const failed = new Map(all.flatMap(({ job, reason }) => (job && typeof job === 'object' && 'id' in job ? [[String(job.id), reason] as const] : [])));
    // A clear no: from here on we know that the shop does not have it, also when its line is gone.
    for (const [id, reason] of failed) if (reason !== UNKNOWN && session.mine().some((e) => e.id === id && !e.refused && !e.gone)) learn(id, { it: 'no', known: versionOf(now.get(), id) });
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
    // The line that asked at the door comes back by itself.
    if (socket && name !== 'door') open();
  }
  /** A job that went out without the form and got no answer. Null: the shop does not have it. */
  async function known(entry: Pick<Mine, 'id' | 'shopId'>): Promise<JobAnswer | null> {
    try { return await read(entry.id, entry.shopId); } catch (error) {
      if (error instanceof NoSuchJob) return null;
      throw error;
    }
  }
  async function settle(entry: Mine) {
    const job = await known(entry);
    if (job) answered(job);
    // The first request for an undo can still be on its way, so its number lives as long as its preview does.
    else if (!(entry.until! > clock.now())) notThere(entry.id);
  }
  /** It has no words of a person, so nothing of it stays. */
  function notThere(id: string) { session.drop(id); mine(); }

  /**
   * A job that this page asked for without the form. It is remembered under its own number before it goes.
   * The same wish again, after an answer that was lost, is the same number: the shop is asked about it before it goes once more.
   */
  async function asked(kind: Mine['kind'], of: string, run: (id: string) => Promise<JobAnswer>, from?: Partial<Mine>, may: () => void = () => undefined): Promise<string> {
    const here = shop!.shopId;
    // What was taken back in the meantime is not taken back a second time.
    const done = (job: JobInSnapshot | undefined) => settled(job) && !(job?.state === 'saved' && kind === 'undo');
    // A page that cannot tell knows nothing of it. Then the shop is asked below.
    const over = (id: string) => { const job = jobOf(now.get(), id); return job?.state !== 'unsure' && done(job); };
    const before = session.mine().find((e) => e.kind === kind && e.of === of && e.shopId === here && e.tried && !over(e.id));
    let job = before ? await known(before) : null;
    // That one had its answer and is over, so this is a new wish.
    const ended = !!before?.taken && !!job && done(job);
    if (ended) job = null;
    // A yes to another preview is another request. The first one can still arrive, so it keeps its own number.
    const id = before && !ended && before.preview === from?.preview ? before.id : crypto.randomUUID();
    if (!job) {
      may();
      const entry: Mine = { formId: form.id, formVersion: form.version, values: {}, send: {}, ...from, ...NEW, id, kind, of, shopId: here, tried: true };
      inThisShop(here);
      if (!session.remember(entry)) throw noRoom();
      mine();
      try { job = await sent(id, () => run(id)); } catch (error) {
        // After a clear no the next try is a new one.
        if (!(error instanceof UnclearAnswer) && permanentReason(error)) notThere(id);
        throw error;
      }
    }
    answered(job);
    // Also the number of an earlier yes, when that one was on its way all the time.
    return job.id;
  }

  async function ask(jobId: string) {
    const entry = entryOf(jobId);
    inThisShop(entry?.shopId);
    if (entry!.of !== undefined) return settle(entry!);
    // From here on it can go out again, so nobody says any more that the shop does not have it.
    if (!session.mark(jobId, after(entry!, { it: 'retry', known: versionOf(now.get(), jobId) }))) throw noRoom();
    // An answer to a question from before this proves nothing about what goes out now.
    counted(jobId);
    mine();
    await outbox?.askAgain(bodyOf(entry!, entry!.shopId!, session.deviceId), true);
  }

  async function readNow(jobId: string) {
    const here = shop?.shopId;
    const entry = entryOf(jobId);
    inThisShop(entry ? entry.shopId : here);
    const job = await known({ id: jobId, shopId: here });
    if (job) answered(job);
    else if (entry && !job) { missing(jobId); mine(); }
    return !!job;
  }

  /** What goes has to be the one record that this entry made, and its receipt names it. */
  function takes(preview: UndoPreview) {
    const receipt = savedBy(now.get(), jobOf(now.get(), preview.targetJobId));
    if (!receipt || !previewFits(preview, receipt, form)) throw Error('Wrong preview');
  }

  const network = (said?: Event) => now.set({ phone: { ...now.get().phone, offline: said ? said.type === 'offline' : !navigator.onLine } });
  window.addEventListener('online', network);
  window.addEventListener('offline', network);
  // It can have come back while this page had no line, and then nobody heard of it.
  network();
  const look = () => { if (document.visibilityState === 'visible') right.look(); };
  document.addEventListener('visibilitychange', look);
  void start();

  return {
    async send(entry) {
      const here = taking();
      if (outbox && here && goesByItself(entry, here)) return enqueue(entry);
      if (entry.shopId && entry.shopId === now.get().shopId && !here) return stopWaiting(entry);
      if (!session.wait(entry)) throw noRoom();
      count();
    },
    async cut() {
      now.set({ cut: 'asked' });
      try {
        const { cutId } = await api.cut('now');
        const look = async (): Promise<void> => {
          const { state } = await api.cutStatus(cutId);
          if (closed) return;
          now.set({ cut: state });
          if (!CUT_ENDS.has(state)) clock.later(700, () => look().catch(onError));
        };
        await look();
      } catch (error) {
        if (error instanceof LetGo) return;
        now.set({ cut: 'failed' });
        onError(error);
      }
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
    async previewUndo(jobId, signal) {
      const here = entryOf(jobId)?.shopId;
      inThisShop(here);
      const ask = async () => {
        const [at, asked] = [head(), right.asks()];
        const preview = await api.previewUndo(jobId, at);
        // The book went on meanwhile, so this one is of a book that is over. Or nobody can say if this person may still see it.
        if (!preview || at !== head() || right.since(asked) || !now.get().valuesShown) return null;
        takes(preview);
        return preview;
      };
      return waits.of(jobId, (end) => waitForPreview({ ask, ring: () => api.wake(), clock, signal: end }), signal);
    },
    async undo(preview) {
      inThisShop(entryOf(preview.targetJobId)?.shopId);
      takes(preview);
      // The person read what goes in one version of the book. In a newer one it can be something else.
      const still = () => { if (head() !== preview.expectedHead) throw Error('The book went on after this preview'); };
      await asked('undo', preview.targetJobId, (id) => api.requestUndo(id, preview.previewId), { goneRow: preview.gone.find((r) => r.file === form.file)?.key, preview: preview.previewId, until: Date.parse(preview.endsAt) }, still);
    },
    async restore(to) {
      // The person read what goes, in one version of the book. Over a newer one it would take out what nobody saw.
      if (stands(to, now.get()) !== 'yes') throw Error('The book went on after this question');
      await asked('restore', String(to.rev), (id) => api.restoreCopy(id, to.rev, to.head));
    },
    ask,
    look: () => void socket?.send({ t: 'need_snapshot' }),
    read: readNow,
    again() {
      failures = 0;
      if (now.get().link === 'ended') { shop = null; outbox?.close(); outbox = undefined; drop({ page: null, shopId: undefined, failed: new Map() }); void start(); } else open();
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
