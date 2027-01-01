import type { JobAnswer, JobInSnapshot, LiveEvent } from '@1994/contract';
import './match';
import { emptied, initial, settled, type EventOf, type Page } from './page';
import type { Unread } from './hear';
import { note } from './note';
import { neither, type Proofs } from './proofs';

export { initial, type Page };

/** Sequence numbers restart on every connection. What was said about the jobs stays. */
export function reconnect(page: Page): Page {
  return { ...page, seq: 0, forAll: page.forAll + 1, lineRights: 0, needSnapshot: true, keyboard: undefined, needFullScreen: page.needFullScreen || !!page.screen };
}

export function signalAge(page: Page, now: number) {
  return page.lastSignal === undefined ? null : Math.max(0, now - page.lastSignal);
}

function bytes(data: string) {
  return Uint8Array.from(atob(data), c => c.charCodeAt(0));
}

function screenUpdate(page: Page, e: EventOf<'screen'>): Page {
  const prior = page.screen;
  const { cursor, frame } = e;
  if (e.full) {
    const screen = { cursor, frame, rows: e.rows, cols: e.cols, table: e.table, cells: bytes(e.cells), colours: bytes(e.colours) };
    return { ...page, screen, needFullScreen: false };
  }
  if (!prior || page.needFullScreen || prior.frame !== e.baseFrame || e.changed.some(p => p.row >= prior.rows)) {
    return { ...page, needFullScreen: true };
  }
  const cells = prior.cells.slice();
  const colours = prior.colours.slice();
  for (const change of e.changed) {
    cells.set(bytes(change.cells), change.row * prior.cols);
    colours.set(bytes(change.colours), change.row * prior.cols);
  }
  return { ...page, screen: { ...prior, frame, cursor, cells, colours } };
}

/** An entry that was in the book already. */
const ENDED: ReadonlySet<unknown> = new Set(['saved', 'undone']);

/** One more word about this entry. */
const more = ({ words }: Page, id: string) => new Map(words).set(id, (words.get(id) ?? 0) + 1);

/** It has a higher version than anybody named here, or another state under the same one. */
export function saysNew({ book }: Page, { id, stateVersion }: JobInSnapshot, state?: JobInSnapshot['state']): boolean {
  const known = book.get(id);
  return !known || stateVersion > known.version || (stateVersion === known.version && !known.torn && state !== undefined && state !== known.state);
}
/**
 * The entry that this word changed beside its own, when nobody told of it before: the one that a saved undo names. ALL: a saved restore, or an undo that
 * nobody can read to the end, can have changed any. `state` is left out when nobody could read it, and then it can be saved.
 */
const ALL = Symbol();
function touches(before: Proofs, { id, kind, receipt }: JobInSnapshot, state?: JobInSnapshot['state']): string | typeof ALL | undefined {
  if ((kind !== 'restore' && kind !== 'undo') || (state ?? 'saved') !== 'saved' || before.get(id)?.state === 'saved') return;
  return (kind === 'undo' && receipt?.targetJobId) || ALL;
}
/** Nobody says Saved or Undone of them any more, before there is a newer word about each. Saved without its receipt is "checking again". */
const unsaid = (page: Page, which: (job: JobInSnapshot) => boolean) =>
  new Map([...page.jobs].map(([id, job]) => [id, ENDED.has(job.state) && which(job) ? { ...job, state: 'saved' as const, receipt: undefined } : job]));
/** Something was lost that can be about any entry. */
export const lost = (page: Page, but?: string): Page => ({ ...page, toldRev: NaN, forAll: page.forAll + 1, jobs: unsaid(page, ({ id }) => id !== but) });

const floorOf = (page: Page, id: string) => page.floors.get(id) ?? page.floor;
/** From here on a message or a picture of a book before `rev` is late for what this word changed. */
function raised(page: Page, self: string, other: string | typeof ALL, rev: number): Pick<Page, 'floors' | 'floor'> {
  if (other !== ALL) return { floor: page.floor, floors: new Map(page.floors).set(other, Math.max(floorOf(page, other), rev)) };
  return { floor: Math.max(page.floor, rev), floors: new Map([...page.floors].map(([id, old]) => [id, Math.max(old, rev)])).set(self, floorOf(page, self)) };
}
/** What this word says about other entries. `headRev`: of the message that brought it. An answer has none, and then only an answer about the entry itself counts. */
function touch(before: Proofs, job: JobInSnapshot, page: Page, state: JobInSnapshot['state'] | undefined = job.state, headRev = Infinity): Page {
  const other = touches(before, job, state);
  if (!other) return page;
  const floors = raised(page, job.id, other, job.receipt?.rev ?? headRev);
  if (other === ALL) return { ...lost(page, job.id), ...floors };
  return { ...page, ...floors, toldRev: NaN, words: more(page, other), jobs: unsaid(page, ({ id, state }) => id === other && state === 'saved') };
}

/**
 * A late word can take Saved away and never give it. When it holds something new, its version and its state are known from then on and it counts as a
 * word. Its receipt is thrown away.
 */
function lateWord(page: Page, job: JobInSnapshot, state?: JobInSnapshot['state'], compare = false, headRev?: number): Page {
  const { id, kind, stateVersion } = job;
  const known = page.book.get(id);
  const book = new Map(page.book);
  // Only what was made for the same eyes can be compared. Another receipt under the same version is two contents.
  if (compare && known?.version === stateVersion && !known.torn) note(book, job);
  if (!(book.get(id)?.torn && !known?.torn) && !saysNew(page, job, state)) return page;
  note(book, job, { state });
  // Saved without its receipt is "checking again", until the next word or the next answer.
  const word = book.get(id)!.torn ? neither(job) : { id, kind, state: 'saved' as const, stateVersion };
  return touch(page.book, job, { ...page, book, words: more(page, id), jobs: new Map(page.jobs).set(id, word) }, state, headRev);
}

/**
 * An answer of the database goes into the same list as what the machine says. One from before this person could see more or less says nothing.
 * `late`: it was on its way while a newer word came.
 */
export function answer(page: Page, job: JobAnswer, late = false): Page {
  if (job.shopId !== page.shopId || job.rightsVersion < page.rights) return page;
  const now = under(page, job.rightsVersion);
  // Nobody could read its receipt. Its state counts all the same.
  const damaged = job.state === 'saved' && !job.receipt && !job.receiptTooLarge ? { state: job.state } : undefined;
  if (late) return lateWord(now, job, job.state, !damaged);
  const book = new Map(now.book);
  const word = note(book, job, damaged);
  const floors = floorOf(now, job.id) === Infinity ? new Map(now.floors).set(job.id, 0) : now.floors;
  return word ? touch(now.book, job, { ...now, book, floors, jobs: new Map(now.jobs).set(job.id, word) }) : now;
}

/** The shop does not have this number. So nothing that was heard of it counts any more, and the next word about it is the first one. */
export function forget(page: Page, id: string): Page {
  const [book, jobs] = [new Map(page.book), new Map(page.jobs)];
  return book.delete(id) || jobs.delete(id) ? (jobs.delete(id), { ...page, book, jobs }) : page;
}

/** The page under these rights. When they went up, nothing that it was told before stays, and it waits for a new picture. */
const under = (page: Page, rights: number): Page => (page.rights && rights > page.rights ? emptied(page, { rights }) : page.rights === rights ? page : { ...page, rights });

/** unread = the words in it that are only a mark that nobody can tell, each with what could be read of it. */
export function receive(page: Page, e: LiveEvent, now: number, unread?: Unread): Page {
  const next = take(page, e, now, unread);
  // Also when a machine sends it by mistake, and nobody asks for it.
  return next.sees === 'no_screen' ? { ...next, screen: undefined, bytes: undefined, needFullScreen: false } : next;
}
function take(before: Page, e: LiveEvent, now: number, unread?: Unread): Page {
  if (e.shopId !== before.shopId || e.fence < before.fence) return before;
  if (e.fence === before.fence && e.seq <= before.seq) return before;
  const page = e.t === 'snapshot' ? under(before, Math.max(before.rights, e.rightsVersion)) : before;
  const base = e.fence > page.fence ? reconnect(page) : page;
  const gap = e.seq !== base.seq + 1;
  const needFullScreen = base.needFullScreen || (gap && !!base.screen);
  // What was lost in between can be about any entry. A new line begins with a number of its own, and its picture is new.
  const next = { ...(gap && base.seq ? lost(base) : base), fence: e.fence, seq: e.seq, lastSignal: now, needFullScreen };
  if (e.t === 'job') next.words = more(page, e.id);
  const book = new Map(page.book);
  // A message about one entry has one word.
  const damaged = e.t === 'job' ? unread?.values().next().value : undefined;
  const state = e.t === 'job' && !damaged ? e.state : damaged?.state;
  if (e.t === 'record' && e.op === 'too_large') next.large = new Map(page.large).set('key' in e ? e.key : '', e.rev);
  if (e.t === 'snapshot') {
    // It was made for what this person could see before, so each entry in it is a late word. As long as it knows of no newer book, the rest stays.
    if (e.rightsVersion < page.rights) {
      const late = { ...e.jobs.reduce<Page>((all, job) => lateWord(all, job, unread?.has(job) ? unread.get(job)!.state : job.state, false, e.headRev), next), needSnapshot: true };
      return e.headRev > next.toldRev ? lost(late) : late;
    }
    if (e.eventNo < page.eventNo || e.headRev < page.headRev) return { ...lost(next), needSnapshot: true };
    // A job that the picture does not name is as it was. Only when the book went on, or the job was still on its way, nobody knows: then its version stays, and it is asked about.
    const stateOf = (job: JobInSnapshot) => (unread?.has(job) ? unread.get(job)!.state : job.state);
    const changed = e.jobs.map((job) => touches(page.book, job, stateOf(job)));
    const same = e.headRev === next.toldRev && !changed.includes(ALL);
    // For these it is a picture of too old a book.
    const old = e.jobs.filter(({ id }) => e.headRev < floorOf(page, id));
    const named = new Set<unknown>([...e.jobs.map((j) => j.id), ...changed]);
    const jobs = new Map([...next.jobs].filter(([id, job]) => !named.has(id) && same && settled(job)));
    for (const job of e.jobs) {
      if (old.includes(job)) { const shown = next.jobs.get(job.id); if (shown) jobs.set(job.id, shown); continue; }
      const word = note(book, job, unread?.get(job)) ?? jobs.get(job.id) ?? next.jobs.get(job.id);
      if (word) jobs.set(job.id, word);
    }
    const floors = e.jobs.reduce((all, job, n) => (changed[n] ? { ...all, ...raised(all, job.id, changed[n]!, job.receipt?.rev ?? e.headRev) } : all), page);
    const seen: Page = {
      ...next, floor: floors.floor, floors: floors.floors, forAll: next.forAll + 1, lineRights: e.rightsVersion, headRev: e.headRev, toldRev: e.headRev, eventNo: e.eventNo, power: e.power, paused: e.paused,
      lineReason: undefined, boxes: new Map(), jobs, book, needSnapshot: false,
    };
    return old.reduce<Page>((all, job) => lateWord(all, job, stateOf(job), !unread?.has(job) && e.rightsVersion === page.rights, e.headRev), seen);
  }
  if (base.needSnapshot || gap) {
    const late = { ...next, needSnapshot: true, needFullScreen: needFullScreen || !!base.screen || e.t === 'screen' };
    const old = e.t === 'job' ? next.jobs.get(e.id) : undefined;
    // Nothing is said from it before the new picture. But it is known now, so an older picture cannot bring back what was before it, and what it ends goes.
    const word = e.t === 'job' ? note(book, e, damaged, base.lineRights === page.rights) : undefined;
    const over = old && word && (word.stateVersion > old.stateVersion || word.state !== old.state);
    // An undo names itself and not what it took back, and a record names no entry at all. After those every picture of an older book is too old.
    const rev = e.t === 'record' ? e.rev : e.t === 'job' && touches(page.book, e, state) ? e.headRev : 0;
    const heard = { ...late, book, ...(over && { jobs: new Map([...next.jobs].filter(([id]) => id !== old.id)) }), headRev: Math.max(page.headRev, rev) };
    return e.t === 'job' ? touch(page.book, e, heard, state, e.headRev) : rev > next.toldRev ? lost(heard) : heard;
  }
  switch (e.t) {
    case 'screen': return screenUpdate(next, e);
    case 'box': {
      const phases = new Map(page.boxes.get(e.jobId)).set(e.key, e.phase);
      return { ...next, boxes: new Map(page.boxes).set(e.jobId, phases) };
    }
    case 'job': {
      if (e.headRev < floorOf(page, e.id)) return lateWord(next, e, state, !damaged, e.headRev);
      const job = note(book, e, damaged);
      if (!job) return next;
      if (e.state === 'saved' && e.headRev < page.headRev) return { ...lost({ ...next, book }), needSnapshot: true };
      // A step of the book is known when it is the first "saved" of an entry, and its own receipt has exactly that version. Nothing else is one.
      const step = e.state === 'saved' && (e.kind === 'add' || e.kind === 'edit') && e.headRev === page.toldRev + 1 && e.receipt?.rev === e.headRev && !ENDED.has(page.book.get(e.id)?.state);
      return touch(page.book, e, { ...next, jobs: new Map(page.jobs).set(e.id, job), book, headRev: Math.max(page.headRev, e.headRev), ...(step && { toldRev: e.headRev }) }, state, e.headRev);
    }
    case 'power': return { ...next, power: e.state, needSnapshot: e.state !== 'on' };
    case 'keyboard': return { ...next, keyboard: e };
    case 'line': return { ...next, paused: e.paused, lineReason: e.reason };
    case 'record': return { ...next, headRev: Math.max(page.headRev, e.rev) };
    case 'bytes': return { ...next, bytes: { file: e.file, at: e.at, hex: e.hex } };
    case 'here': return next;
  }
}
