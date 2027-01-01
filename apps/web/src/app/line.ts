// The line to the old computer: the visitor's shop, the door, the socket and the entries that go out.
// Loaded after the first screen. It writes what it hears into the one store and invents nothing.
import { CONTRACT_VERSION, type CloudJob, type CutStatus, type DoorAnswer, type Form, type GuestShop, type JobInSnapshot } from '@1994/contract';
import { inFile, stands, told, yes, type Named, type Question, type When } from '../desk/history/asked';
import { backend } from '../phone/backend';
import { live } from '../phone/live';
import { eraseRows, openOutbox } from '../phone/outbox';
import { fromDoor } from '../phone/door';
import type { Page } from '../phone/store';
import { NoSuchJob, UnclearAnswer } from '../phone/answer';
import { permanentReason } from '../phone/delivery';
import { outboxOf, UNKNOWN, type Addresses, type Mine, type Session } from '../session';
import { dropDatabase } from './forget';
import { after, type Happened } from './job';
import { jobOf, letGo, settled, versionOf, type Line, type NowStore } from './now';
import { previews, waitForPreview } from './preview';
import { OtherRecord, sameRecord } from './reread';
import { goesByItself, type OpenShop } from './whichShop';
import { withPage } from './withPage';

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
  now: Date.now,
  later: (ms, run) => { const t = setTimeout(() => void run(), ms); return () => clearTimeout(t); },
};
const LOOK_EVERY = 15000;
/** So long the page asks what became of a cut. After that nobody can tell. */
const CUT_PATIENCE = 600000;
const noRoom = () => new DOMException('This browser has no room', 'QuotaExceededError');
const status = (error: unknown) => (error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0);

export function openLine({ addresses, session, now, form, onError = () => undefined, clock = ownClock, request, rpc, Socket = WebSocket }: Options): Line {
  const place = { gate: addresses.gate, request, onWakeError: onError };
  // A visitor who comes back within the life of the shop gets the same shop again.
  const kept = session.shop();
  const api = backend(rpc ? { ...place, rpc, session: who(kept) } : { ...place, url: addresses.url, publishableKey: addresses.key, session: who(kept) });
  let shop: GuestShop | null = null;
  /** Opened for this visitor, and not written down yet. */
  let made: GuestShop | undefined;
  let socket: ReturnType<typeof live> | undefined;
  let outbox: Awaited<ReturnType<typeof openOutbox>> | undefined;
  let closed = false;
  /** Counts the shops that begin and end here. What was still busy with one before finds out that it is over. */
  let turn = 0;
  /** Counts how often it changed what this person may see. */
  let rights = 0;
  const waits = previews();
  let cancelLook: (() => void) | undefined;
  let failures = 0;
  let cancel: (() => void) | undefined;

  const mine = () => now.set({ mine: session.list(shop?.shopId) });
  /** An answer that is older than another one about the same entry is thrown away. `visit`: and so is one that was asked for before the page let go. */
  const answered = (job: JobInSnapshot, visit: number | undefined) => {
    learn(job.id, { it: 'answer' });
    mine();
    const { answers } = now.get();
    if (visit !== now.get().visit) return;
    if (job.stateVersion >= (answers.get(job.id)?.stateVersion ?? 0)) now.set({ answers: new Map(answers).set(job.id, job) });
  };
  const head = () => now.get().page?.headRev ?? 0;
  /** A good answer that was on its way while the book changed can be out of date, and so can one that was asked for before the last doubt. Then the database is asked again. */
  async function fresh(id: string, ask: () => Promise<JobInSnapshot>): Promise<JobInSnapshot> {
    for (let next = ask; ; next = () => api.readJob(id)) {
      const [before, asked, seen] = [head(), entryOf(id)?.asked, rights];
      const job = await next();
      // What somebody was told who might see more is nothing for somebody who may see less.
      if ((job.state !== 'saved' || before === head()) && asked === entryOf(id)?.asked && seen === rights) return job;
    }
  }
  /** Something happened to an entry of this phone. It counts on this page also when there is no room to write it down. */
  function learn(id: string, what: Happened) { const entry = entryOf(id); if (entry) session.know(id, after(entry, what)); }
  const missing = (id: string) => learn(id, { it: 'missing', known: versionOf(now.get(), id) });
  const count = () => now.set({ waiting: session.toGo(now.get().link === 'ended' ? '' : shop?.shopId) });
  /** The shop that takes entries now. Another tab can have moved this browser to a different one, and then nothing goes to this one. */
  const taking = (): OpenShop | null => {
    if (!shop || now.get().link === 'ended' || (session.shop() ?? shop).shopId !== shop.shopId) return null;
    return { shopId: shop.shopId, guest: session.joined() !== shop.shopId };
  };
  /** Something that names a record or an entry is only asked of the shop it came from. */
  function inThisShop(shopId: string | undefined) {
    if (!shopId || taking()?.shopId !== shopId) throw Error('That shop has ended');
  }
  const entryOf = (id: string) => session.mine().find((e) => e.id === id);
  const later = (ms: number, run: () => void) => { cancel?.(); cancel = clock.later(ms, async () => run()); };

  const onPage = (page: Page) => {
    const before = now.get().page;
    now.set(withPage(now.get(), page, form));
    // The shop has one that it said no to. An earlier send of it was only slow. So nobody says any longer that it is not there.
    let more = false;
    for (const { id, refused, gone, taken, since = 0 } of now.get().mine) {
      const job = page.jobs.get(id);
      if (!job) continue;
      if (refused) { if (!before?.jobs.has(id)) void ask(id).catch(onError); continue; }
      if (page.needSnapshot) continue;
      // A new picture still has one that the database did not find. Only the database can end that doubt, so it is asked again.
      if (gone) { if (!before || before.needSnapshot) void readNow(id).catch(onError); continue; }
      // The machine named it, so the shop has it. That stays known also when the next answer does not come.
      if (!taken && job.stateVersion > since) { learn(id, { it: 'answer' }); more = true; }
    }
    if (more) mine();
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
    if (sees !== now.get().sees) rights++;
    now.set({ ...(sees !== now.get().sees && letGo(now.get())), link, quietFrom, lostAt: undefined, phone: { ...said, offline: phone.offline }, sees });
    if (link === 'busy') later(20000, open);
  }

  async function door() {
    const own = turn;
    try {
      const answer = await api.door();
      failures = 0;
      return answer;
    } catch (error) {
      // It asked for a shop that is over by now. That says nothing about this page.
      if (own !== turn) throw error;
      if ([401, 403, 404, 410].includes(status(error))) ended();
      else lost();
      throw error;
    }
  }

  const lost = () => now.set({ link: 'lost', lostAt: now.get().lostAt ?? clock.now() });

  /** The shop of this visitor is gone. What waited for it was never typed in. */
  function ended() {
    turn++;
    waits.stop(Error('That shop has ended'));
    socket?.close();
    if (shop) session.forgetShop(shop.shopId);
    now.set({ ...letGo(now.get()), link: 'ended', shop: false, askedAt: undefined });
    mine();
    outbox?.close();
    outbox = undefined;
    count();
  }

  function open() {
    if (closed || !shop) return;
    socket?.close();
    now.set({ link: 'opening', askedAt: now.get().page?.screen ? undefined : now.get().askedAt ?? clock.now(), quietFrom: now.get().quietFrom ?? clock.now() });
    socket = live({ shopId: shop.shopId, known: socket?.page, door, Socket, clock, onPage, onDoor, onError });
    void api.wake().catch(() => undefined); // onWakeError already heard it
  }

  async function start() {
    if (closed) return;
    const own = ++turn;
    const over = () => closed || turn !== own;
    // A new try after a lost one stays "lost", so the page does not blink between the two.
    if (now.get().link !== 'lost') now.set({ link: 'opening', quietFrom: now.get().quietFrom ?? clock.now(), askedAt: now.get().askedAt ?? clock.now() });
    try {
      shop = session.shop();
      session.leaveOldShops(shop?.shopId ?? '');
      mine();
      if (!shop) {
        made ??= await api.openGuestShop();
        if (over()) return;
        // Another tab can have gone to a shop meanwhile. One browser is in one shop.
        shop = session.shop() ?? made;
      }
      if (!session.keepShop(shop)) throw noRoom();
      made = undefined;
      session.leaveOldShops(shop.shopId);
      api.enter(shop);
      const other = now.get().shopId !== shop.shopId;
      if (other) waits.stop(Error('That shop has ended'));
      now.set({ shop: true, shopId: shop.shopId, mine: session.list(shop.shopId), ...(other && { sees: true }) });
      await openEntries(shop, over);
      if (over()) return;
      open();
      void sweep(shop.shopId);
    } catch (error) {
      if (over()) return;
      onError(error);
      lost();
      later(Math.min(30000, 1000 * 2 ** failures++), () => void start());
    }
  }

  /** Deletes the lines of shops that are over. Where an entry of such a shop is still in the list, all but that one goes: nobody would see the rest. */
  async function sweep(shopId: string) {
    // The shop of the browser too: another tab can be in that one already.
    const open = [shopId, session.shop()?.shopId];
    for (const old of session.outboxes().filter((id) => !open.includes(id))) {
      const left = new Set(session.mine().filter((e) => e.shopId === old).map((e) => e.id));
      await (left.size ? eraseRows(old, (id) => !id || !left.has(id)) : dropDatabase(outboxOf(old)).then(() => session.forgetOutbox(old))).catch(onError);
    }
  }

  async function openEntries({ shopId }: GuestShop, over: () => boolean) {
    outbox?.close();
    if (!session.keepOutbox(shopId)) throw noRoom();
    async function readOwn(id: string) {
      try { return await fresh(id, () => api.readJob(id, shopId)); } catch (error) {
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
      send: (job) => (entryOf(job.id)?.taken ? readOwn(job.id) : fresh(job.id, () => api.addJob(job))),
      onChange: (_, answer) => { if (answer) answered(answer, now.get().visit); count(); void refused(); },
      mayGo(id) {
        const entry = entryOf(id);
        if (session.shop()?.shopId !== shopId || (entry && !session.mark(id, after(entry, { it: 'goes' })))) return false;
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
    await goOn(shopId);
    if (!over()) lookAgain();
  }

  /** A tab that was closed cannot send what it left. So each open one looks for that now and then. */
  function lookAgain(asking: ReadonlySet<string> = new Set()) {
    cancelLook?.();
    const here = outbox;
    cancelLook = clock.later(LOOK_EVERY, async () => {
      if (closed || !here || outbox !== here) return;
      // A page that slept was told nothing about another shop.
      if (session.shop()?.shopId !== shop!.shopId) return leave();
      // Nobody looks at it, so it keeps no database awake.
      if (document.visibilityState === 'hidden') return lookAgain(asking);
      const open = new Set(session.mine().filter((e) => e.of !== undefined && e.tried && !e.taken).map((e) => e.id));
      await goOn(shop!.shopId, asking).catch(onError);
      if (!closed && outbox === here) lookAgain(open);
    });
  }
  /** This browser is in another shop now, or in none. */
  const leave = () => { ended(); mine(); };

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

  /** The database says that this shop is over. That says nothing against what was proven before. */
  function overBy(error: unknown, shopId: string | undefined) {
    if (status(error) === 410 && shop && shop.shopId === shopId && now.get().link !== 'ended') ended();
  }
  /** A job that went out without the form and got no answer. Null: the shop does not have it. */
  async function known(entry: Pick<Mine, 'id' | 'shopId'>): Promise<JobInSnapshot | null> {
    try { return await fresh(entry.id, () => api.readJob(entry.id, entry.shopId)); } catch (error) {
      if (error instanceof NoSuchJob) return null;
      overBy(error, entry.shopId);
      throw error;
    }
  }
  async function settle(entry: Mine) {
    const { visit } = now.get();
    const job = await known(entry);
    if (job) answered(job, visit);
    // The first request for an undo can still be on its way, so its number lives as long as its preview does.
    else if (!(entry.until! > clock.now())) notThere(entry);
  }
  /** Words of a person stay until the person knows. An undo has none. */
  function notThere({ id, kind }: Pick<Mine, 'id' | 'kind'>) {
    if (kind === 'edit') learn(id, { it: 'no', known: versionOf(now.get(), id) });
    else session.drop(id);
    mine();
  }

  /**
   * A job that this page asked for without the form. It is remembered under its own number before it goes.
   * The same wish again, after an answer that was lost, is the same number: the shop is asked about it before it goes once more.
   * `own` = the number that this tab gave it. Then no wish of another tab is taken for it.
   */
  async function asked(kind: Mine['kind'], of: string, run: (id: string) => Promise<JobInSnapshot>, from?: Partial<Mine>, may: () => void = () => undefined, own?: string): Promise<string> {
    const here = shop!.shopId;
    const { visit } = now.get();
    // What was taken back or kept in the meantime is not done a second time.
    const done = (job: JobInSnapshot | undefined) => settled(job) && !(job?.state === 'saved' && (kind === 'undo' || kind === 'edit'));
    const before = session.mine().find((e) => (own ? e.id === own : e.kind === kind && e.of === of && e.shopId === here && e.tried && !done(jobOf(now.get(), e.id))));
    let job = before ? await known(before) : null;
    // That one had its answer and is over, so this is a new wish.
    const over = !own && !!before?.taken && !!job && done(job);
    if (over) job = null;
    // A yes to another preview is another request. The first one can still arrive, so it keeps its own number.
    const id = own ?? (before && !over && before.preview === from?.preview ? before.id : crypto.randomUUID());
    if (!job) {
      may();
      const entry: Mine = { formId: form.id, formVersion: form.version, values: {}, send: {}, ...from, id, kind, of, shopId: here, tried: true, taken: undefined, gone: undefined, since: undefined, asked: undefined, sample: undefined, noted: undefined, refused: undefined };
      inThisShop(here);
      if (!session.remember(entry)) throw noRoom();
      mine();
      try { job = await fresh(id, () => run(id)); } catch (error) {
        // After a clear no the next try is a new one. One that went out before stays in the list, because that first one can still be on its way.
        if (!(error instanceof UnclearAnswer) && permanentReason(error)) notThere(id === before?.id ? before : { id, kind: 'undo' });
        throw error;
      }
    }
    answered(job, visit);
    // Also the number of an earlier yes, when that one was on its way all the time.
    return job.id;
  }

  /** Sends one yes, and writes down what the shop said to it. */
  async function wish(q: Question, run: (id: string) => Promise<JobInSnapshot>, from?: Partial<Mine>) {
    if (stands(q, now.get()) !== 'yes') return;
    inThisShop(q.shopId);
    const id = yes(now, q);
    try {
      await asked(q.kind as 'undo' | 'restore', q.kind === 'undo' ? q.jobId! : q.target, run, from, undefined, id);
      told(now, id, { said: 'accepted' });
    } catch (error) {
      told(now, id, { said: !(error instanceof UnclearAnswer) && permanentReason(error) ? 'refused' : 'unknown' });
      throw error;
    }
  }

  /** Only the newest cut moves the lamp on the page. */
  function lamp(id: string, cut: CutStatus['state'] | undefined) {
    if (now.get().link !== 'ended' && now.get().asks?.findLast((a) => a.q.kind === 'cut')?.id === id) now.set({ cut });
  }
  /** Asks the gate about one cut until it names an end. */
  async function followCut(id: string, cutId: string, since = clock.now()): Promise<void> {
    const said = () => (closed ? undefined : now.get().asks?.find((a) => a.id === id)?.said);
    if (!said()) return;
    try {
      const { state } = await api.cutStatus(cutId);
      if (!said()) return;
      // That the power stopped stays true, whatever comes after it.
      const stopped = said() === 'proven';
      lamp(id, state === 'failed' && stopped ? undefined : state);
      if (state !== 'asked' && !stopped) told(now, id, { said: state === 'failed' ? 'refused' : 'proven' });
      if (state === 'ready' || state === 'failed') return;
      if (clock.now() - since > CUT_PATIENCE) throw Error('Nobody says what became of the cut');
      clock.later(700, () => followCut(id, cutId, since));
    } catch (error) {
      if (!said()) return;
      if (said() !== 'proven') told(now, id, { said: 'unknown' });
      lamp(id, undefined);
      onError(error);
    }
  }

  async function ask(jobId: string) {
    const entry = entryOf(jobId);
    inThisShop(entry?.shopId);
    if (entry!.of !== undefined) return settle(entry!);
    // From here on it can go out again, so nobody says any more that the shop does not have it.
    if (!session.mark(jobId, after(entry!, { it: 'retry', known: versionOf(now.get(), jobId) }))) throw noRoom();
    mine();
    await outbox?.askAgain(bodyOf(entry!, entry!.shopId!, session.deviceId), true);
  }

  async function readNow(jobId: string) {
    const here = shop?.shopId;
    const { visit } = now.get();
    const entry = entryOf(jobId);
    inThisShop(entry ? entry.shopId : here);
    const job = await known({ id: jobId, shopId: here });
    // A page that went to another shop meanwhile shows nothing of this one.
    if (job) answered(job, visit);
    else if (entry && !job) { missing(jobId); mine(); }
    return !!job;
  }

  const connected = () => now.set({ phone: { ...now.get().phone, offline: false } });
  const disconnected = () => now.set({ phone: { ...now.get().phone, offline: true } });
  const elsewhere = ({ key }: StorageEvent) => {
    // Another tab wrote down what became of an entry. This one must not say any longer that it waits.
    if (key?.startsWith('1994:mine')) { mine(); count(); }
    // Another tab went to another shop. What is written here was meant for this one, so nothing goes on by itself.
    const stored = key === '1994:shop' ? session.shop() : null;
    if (shop && stored && stored.shopId !== shop.shopId && now.get().link !== 'ended') leave();
  };
  window.addEventListener('storage', elsewhere);
  window.addEventListener('online', connected);
  window.addEventListener('offline', disconnected);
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
        if (told(now, id, { said: 'accepted', cutId })) await followCut(id, cutId);
      } catch (error) {
        const no = !!permanentReason(error);
        if (told(now, id, { said: no ? 'refused' : 'unknown' })) lamp(id, no ? 'failed' : undefined);
        onError(error);
      }
    },
    async lookAgain(id) {
      const one = now.get().asks?.find((a) => a.id === id);
      if (!one) return;
      const { q, cutId, said } = one;
      inThisShop(q.shopId);
      if (q.kind !== 'cut') {
        const job = await known({ id, shopId: q.shopId });
        if (job && told(now, id, { said: 'accepted' })) answered(job, now.get().visit);
        return;
      }
      if (said === 'unknown' && cutId) { told(now, id, { said: 'accepted' }); return followCut(id, cutId); }
      const key = q.jobId && (jobOf(now.get(), q.jobId)?.receipt as Named | undefined)?.changedRowKey;
      if (!key || inFile(now.get(), form, q.jobId!)) return void socket?.send({ t: 'need_snapshot' });
      const at = head();
      const row = (await api.findRecords(form.id, key)).find((r) => r.key === key);
      // The book went on meanwhile, so this is about one that is over.
      if (row && at === head()) told(now, id, { row: { key, rev: row.rev, head: at } });
    },
    async takeKeyboard() { inThisShop(shop?.shopId); await asked('desk', '', api.takeKeyboard); },
    giveKeyboard() {
      const { keyboard } = socket?.page ?? {};
      if (keyboard?.holder === 'person' && keyboard.mine) socket?.send({ t: 'give_keyboard', jobId: keyboard.jobId, lease: keyboard.lease });
    },
    press: (key) => void socket?.press(key),
    async find(formId, query) {
      const at = shop?.shopId;
      inThisShop(at);
      const rows = await api.findRecords(formId, query);
      // These records are of the shop that was asked, and of no other.
      inThisShop(at);
      return rows;
    },
    async previewUndo(jobId, signal, shopId) {
      const here = shopId ?? entryOf(jobId)?.shopId;
      inThisShop(here);
      const ask = async () => {
        const at = head();
        try {
          const preview = await api.previewUndo(jobId, at);
          // The book went on meanwhile, so this one is of a book that is over.
          return at === head() ? preview : null;
        } catch (error) { overBy(error, here); throw error; }
      };
      return waits.of(jobId, (end) => waitForPreview({ ask, ring: () => api.wake(), clock, signal: end }), signal);
    },
    async undo(preview, q) {
      const from = { preview: preview.previewId, until: Date.parse(preview.endsAt) };
      if (q) return wish(q, (id) => api.requestUndo(id, preview.previewId), from);
      inThisShop(entryOf(preview.targetJobId)?.shopId);
      // The person read what goes in one version of the book. In a newer one it can be something else.
      const still = () => { if (head() !== preview.expectedHead) throw Error('The book went on after this preview'); };
      await asked('undo', preview.targetJobId, (id) => api.requestUndo(id, preview.previewId), from, still);
    },
    restore: (q) => wish(q, (id) => api.restoreCopy(id, Number(q.target), q.head)),
    async keepMine(entry) {
      inThisShop(entry.shopId);
      if (!entry.row) throw Error('Only a change of a record can be kept over another one');
      const row = (await api.findRecords(entry.formId, entry.row.key)).find((r) => r.key === entry.row!.key);
      if (!row) throw Error('The record is gone');
      // The same number can be somebody else by now, and then these words are not for them.
      if (!sameRecord({ rowVersion: entry.row.rowVersion, hash: entry.row.seenHash }, row, now.get().page?.jobs.values())) throw new OtherRecord(row);
      inThisShop(entry.shopId);
      return asked('edit', entry.id, (id) => api.keepMine(id, entry.id, row.rowVersion, row.hash), { ...entry, row: { key: row.key, rowVersion: row.rowVersion, seenHash: row.hash }, was: row.values });
    },
    ask,
    look: () => void socket?.send({ t: 'need_snapshot' }),
    read: readNow,
    again() {
      failures = 0;
      if (now.get().link === 'ended') { shop = null; outbox?.close(); outbox = undefined; now.set({ ...letGo(now.get()), shopId: undefined, failed: new Map() }); void start(); } else open();
    },
    close() {
      closed = true;
      waits.stop(Error('This page is gone'));
      cancel?.();
      cancelLook?.();
      window.removeEventListener('storage', elsewhere);
      window.removeEventListener('online', connected);
      window.removeEventListener('offline', disconnected);
      api.stopWakes();
      socket?.close();
      outbox?.close();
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
