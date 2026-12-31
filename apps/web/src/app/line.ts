// The line to the old computer: the visitor's shop, the door, the socket and the entries that go out.
// Loaded after the first screen. It writes what it hears into the one store and invents nothing.
import { CONTRACT_VERSION, type CloudJob, type DoorAnswer, type Form, type GuestShop, type JobInSnapshot } from '@1994/contract';
import { backend } from '../phone/backend';
import { live } from '../phone/live';
import { openOutbox } from '../phone/outbox';
import { fromDoor } from '../phone/door';
import type { Page } from '../phone/store';
import { outboxOf, UNKNOWN, type Addresses, type Mine, type Session } from '../session';
import { dropDatabase } from './forget';
import type { Line, NowStore } from './now';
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
const CUT_ENDS = new Set(['ready', 'failed']);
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
  let visited = false;
  let failures = 0;
  let cancel: (() => void) | undefined;

  const mine = () => now.set({ mine: session.mine() });
  /** An answer that is older than another one about the same entry is thrown away. */
  const answered = (job: JobInSnapshot) => {
    const { answers } = now.get();
    if (job.stateVersion >= (answers.get(job.id)?.stateVersion ?? 0)) now.set({ answers: new Map(answers).set(job.id, job) });
  };
  const head = () => now.get().page?.headRev ?? 0;
  /** A good answer that was on its way while the book changed can be out of date, so the database is asked again. */
  async function fresh(id: string, ask: () => Promise<JobInSnapshot>): Promise<JobInSnapshot> {
    for (let next = ask; ; next = () => api.readJob(id)) {
      const before = head();
      const job = await next();
      if (job.state !== 'saved' || before === head()) return job;
    }
  }
  const count = (inOutbox: number) => {
    const waiting = inOutbox + session.waiting().length;
    now.set({ waiting, phone: { ...now.get().phone, waiting } });
  };
  /** The shop that takes entries now. */
  const taking = (): OpenShop | null => (shop && now.get().link !== 'ended' ? { shopId: shop.shopId, guest: session.joined() !== shop.shopId } : null);
  /** Something of a shop that ended is never asked of another one. */
  function inThisShop(entry: Mine | undefined) {
    const here = taking();
    if (!here || (entry?.shopId && entry.shopId !== here.shopId)) throw Error('That shop has ended');
  }
  const later = (ms: number, run: () => void) => { cancel?.(); cancel = clock.later(ms, async () => run()); };

  const onPage = (page: Page) => now.set(withPage(now.get(), page, form));

  function onDoor(answer: DoorAnswer) {
    const { phone } = now.get();
    // The practice copy starts only after a tap. Until then the page says why no computer is free, and offers it.
    const said = answer.source === 'practice' ? { mode: 'cloud' as const, machine: 'wait' as const } : fromDoor(answer);
    // The door knows of the computer, but it is the computer itself that has to speak. Only "it is starting" is a reason to wait longer.
    const quietFrom = answer.source === 'aws' ? now.get().quietFrom ?? clock.now() : answer.source === 'starting' ? clock.now() : undefined;
    const link = answer.source === 'practice' ? (answer.reason === 'full' ? 'busy' : 'closed') : answer.source === 'old_app' ? 'old' : 'opening';
    now.set({ link, quietFrom, lostAt: undefined, phone: { ...said, offline: phone.offline, waiting: phone.waiting }, sees: answer.source !== 'aws' || answer.sees === 'everything' });
    if (link === 'busy') later(20000, open);
  }

  async function door() {
    try {
      const answer = await api.door();
      failures = 0;
      return answer;
    } catch (error) {
      if ([401, 403, 404, 410].includes(status(error))) ended();
      else lost();
      throw error;
    }
  }

  const lost = () => now.set({ link: 'lost', lostAt: now.get().lostAt ?? clock.now() });

  /** The shop of this visitor is gone. What waited for it was never typed in. */
  function ended() {
    socket?.close();
    if (shop) session.forgetShop(shop.shopId);
    now.set({ link: 'ended', shop: false, askedAt: undefined });
    outbox?.close();
    outbox = undefined;
    count(0);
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
    // A new try after a lost one stays "lost", so the page does not blink between the two.
    if (now.get().link !== 'lost') now.set({ link: 'opening', quietFrom: now.get().quietFrom ?? clock.now(), askedAt: now.get().askedAt ?? clock.now() });
    try {
      shop = session.shop();
      session.leaveOldShops(shop?.shopId ?? '');
      if (!visited) session.dropSeen(shop?.shopId ?? '');
      visited = true;
      mine();
      if (!shop) {
        made ??= await api.openGuestShop();
        if (closed) return;
        // Another tab can have gone to a shop meanwhile. One browser is in one shop.
        shop = session.shop() ?? made;
      }
      if (!session.keepShop(shop)) throw noRoom();
      made = undefined;
      session.leaveOldShops(shop.shopId);
      api.enter(shop);
      now.set({ shop: true, shopId: shop.shopId, mine: session.mine() });
      await openEntries(shop);
      if (closed) return;
      open();
      void sweep(shop.shopId);
    } catch (error) {
      if (closed) return;
      onError(error);
      lost();
      later(Math.min(30000, 1000 * 2 ** failures++), () => void start());
    }
  }

  /** Deletes the lines of shops that are over, when no entry of theirs is left on this page. */
  async function sweep(shopId: string) {
    const left = new Set([shopId, ...session.mine().map((e) => e.shopId)]);
    for (const old of session.outboxes()) if (!left.has(old)) await dropDatabase(outboxOf(old)).then(() => session.forgetOutbox(old), onError);
  }

  async function openEntries({ shopId }: GuestShop) {
    outbox?.close();
    if (!session.keepOutbox(shopId)) throw noRoom();
    outbox = await openOutbox({
      shopId, onError, send: (job) => fresh(job.id, () => api.addJob(job)), readJob: (id) => fresh(id, () => api.readJob(id, shopId)),
      onChange: (n, answer) => { count(n); if (answer) { session.mark(answer.id, { taken: true }); answered(answer); } void refused(); },
      mayGo: (id) => session.shop()?.shopId === shopId && session.mark(id, { tried: true }),
    });
    // The page went away while the database was opening.
    if (closed) return outbox.close();
    count(await outbox.count());
    await refused();
    // Entries that were written before there was a shop. The same job number goes with them.
    for (const entry of session.waiting()) {
      // One that cannot go now stays on this phone, and does not hold up the next one.
      if (goesByItself(entry, taking()!)) await enqueue(entry).catch(onError);
      else if (entry.shopId) await stopWaiting(entry);
    }
  }

  async function refused() {
    const all = (await outbox?.failed()) ?? [];
    const failed = new Map(all.flatMap(({ job, reason }) => (job && typeof job === 'object' && 'id' in job ? [[String(job.id), reason] as const] : [])));
    // A clear no: from here on we know that the shop does not have it.
    for (const [id, reason] of failed) if (reason !== UNKNOWN && session.mine().some((e) => e.id === id && e.tried)) session.mark(id, { tried: undefined });
    now.set({ failed, mine: session.mine() });
  }

  async function enqueue(entry: Mine) {
    if (!outbox || !shop) return;
    // Before it goes, this browser knows which shop it goes to. After that no other shop gets it.
    if (!session.mark(entry.id, { shopId: shop.shopId })) throw noRoom();
    mine();
    await outbox.enqueue(bodyOf(entry, shop.shopId, session.deviceId));
    await stopWaiting(entry);
  }

  /** It has left for its shop, or its shop has ended. The list of last entries still shows it. */
  async function stopWaiting(entry: Mine) {
    session.sent(entry.id);
    count(outbox ? await outbox.count() : 0);
  }

  /** A job that this page asked for without the form. It is remembered under its own number. */
  async function asked(kind: Mine['kind'], run: (id: string) => Promise<JobInSnapshot>, from?: Mine): Promise<string> {
    const id = crypto.randomUUID();
    const entry: Mine = { formId: form.id, formVersion: form.version, values: {}, send: {}, ...from, id, kind, shopId: shop?.shopId, sample: undefined, noted: undefined, seen: undefined, tried: undefined };
    if (!session.remember(entry)) throw noRoom();
    mine();
    answered(await fresh(id, () => run(id)));
    session.mark(id, { taken: true });
    return id;
  }

  const connected = () => now.set({ phone: { ...now.get().phone, offline: false } });
  const disconnected = () => now.set({ phone: { ...now.get().phone, offline: true } });
  /** Another tab went to another shop. What is written here was meant for this one, so nothing goes on by itself. */
  const elsewhere = ({ key }: StorageEvent) => {
    const stored = key === '1994:shop' ? session.shop() : null;
    if (shop && stored && stored.shopId !== shop.shopId && now.get().link !== 'ended') { ended(); mine(); }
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
      session.wait(entry);
      count(outbox ? await outbox.count() : 0);
    },
    async cut() {
      now.set({ cut: 'asked' });
      try {
        const { cutId } = await api.cut('now');
        const look = async (): Promise<void> => {
          const { state } = await api.cutStatus(cutId);
          if (closed) return;
          now.set({ cut: state });
          if (!CUT_ENDS.has(state)) clock.later(700, look);
        };
        await look();
      } catch (error) {
        now.set({ cut: 'failed' });
        onError(error);
      }
    },
    async takeKeyboard() { await asked('desk', api.takeKeyboard); },
    giveKeyboard() {
      const { keyboard } = socket?.page ?? {};
      if (keyboard?.holder === 'person' && keyboard.mine) socket?.send({ t: 'give_keyboard', jobId: keyboard.jobId, lease: keyboard.lease });
    },
    press: (key) => void socket?.press(key),
    find: (formId, query) => api.findRecords(formId, query),
    async previewUndo(jobId) {
      inThisShop(session.mine().find((e) => e.id === jobId));
      return api.previewUndo(jobId, head());
    },
    async undo(preview) {
      inThisShop(session.mine().find((e) => e.id === preview.targetJobId));
      await asked('undo', (id) => api.requestUndo(id, preview.previewId));
    },
    async restore(rev) { await asked('restore', (id) => api.restoreCopy(id, rev, head())); },
    async keepMine(entry) {
      inThisShop(entry);
      if (!entry.row) throw Error('Only a change of a record can be kept over another one');
      const row = (await api.findRecords(entry.formId, entry.row.key)).find((r) => r.key === entry.row!.key);
      if (!row) throw Error('The record is gone');
      return asked('edit', (id) => api.keepMine(id, entry.id, row.rowVersion, row.hash), { ...entry, row: { key: row.key, rowVersion: row.rowVersion, seenHash: row.hash }, was: row.values });
    },
    async ask(jobId) {
      inThisShop(session.mine().find((e) => e.id === jobId));
      await outbox?.askAgain(jobId);
    },
    look: () => void socket?.send({ t: 'need_snapshot' }),
    async read(jobId) {
      const at = shop;
      const job = await fresh(jobId, () => api.readJob(jobId));
      // A page that went to another shop meanwhile shows nothing of this one.
      if (shop === at) answered(job);
    },
    again() {
      failures = 0;
      if (now.get().link === 'ended') { shop = null; outbox?.close(); outbox = undefined; now.set({ page: null, shopId: undefined, answers: new Map() }); void start(); } else open();
    },
    close() {
      closed = true;
      cancel?.();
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
  const { id, formId, formVersion, send: values } = entry;
  const base = { id, deviceId, shopId, placeVersion: FIRST_PLACE, place: 'cloud' as const, formId, formVersion, values };
  return entry.row ? { ...base, kind: 'edit', editsRow: entry.row } : { ...base, kind: 'add' };
}
