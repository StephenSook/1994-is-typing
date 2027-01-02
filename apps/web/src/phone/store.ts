import type { JobAnswer, JobInSnapshot, LiveEvent } from '@1994/contract';
import './match';
import { bare, doubtful, emptied, initial, isOld, settled, sure, type EventOf, type Page } from './page';
import type { Unread } from './hear';
import { note, textOf } from './note';
import { neither, type Damaged, type On } from './proofs';

export { initial, type Page };

/** A new connection: its numbers begin again. `ended`: there was a line before, so the page can have missed something at its end. */
export function reconnect(page: Page, ended = true): Page {
  const next = doubtful({ ...page, seq: 0, live: false, keyboard: undefined, needFullScreen: page.needFullScreen || !!page.screen });
  return ended ? stirred(next) : next;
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

/** Something happened that can be about every entry. So every answer that is on its way is late. */
const stirred = (page: Page): Page => ({ ...page, forAll: page.forAll + 1 });
/** Their proofs go, and the receipts with them. */
function unproven(page: Page, which: (id: string, on: On) => boolean): Page {
  const proofs = new Map([...page.proofs].map(([id, on]) => [id, typeof on === 'object' && which(id, on) ? 'gone' as const : on]));
  return { ...page, proofs, jobs: new Map([...page.jobs].map(([id, job]) => [id, job.receipt && proofs.get(id) === 'gone' ? bare(job) : job])) };
}
/** Nobody can say what was missed, so every entry is in doubt. A picture and other rights take only the proofs that stand without their time. */
const shaken = (page: Page, but?: string): Page => unproven(stirred(page), (id) => id !== but);
const renewed = (page: Page): Page => (page.local ? page : unproven(stirred(page), (_, on) => typeof on === 'object' && !!on.plain));
/** Something was lost that can be about any entry. */
export const lost = (page: Page): Page => shaken(page);
/** Something was said that is about this entry, and that it can have changed by. */
export const disturbed = (page: Page, id: string): Page => unproven({ ...page, words: new Map(page.words).set(id, (page.words.get(id) ?? 0) + 1) }, (one) => one === id);

/** What is known of this entry, or what its word says, when that is not older. */
interface Word { state?: JobInSnapshot['state']; reason?: string; rest?: string; /** Nobody could read all of it. */ damaged?: Damaged }
/** A word that leaves the reason out takes none away that another word named for the same version. */
function reasoned<J extends JobInSnapshot>({ jobs }: Page, job: J): J {
  const was = jobs.get(job.id);
  return job.reason === undefined && was?.stateVersion === job.stateVersion && was.state === job.state && was.reason !== undefined ? { ...job, reason: was.reason } : job;
}
/** One word about an entry: its version, its state and its reason count, whoever said it and however late. It proves nothing. */
function word(page: Page, one: JobInSnapshot, { damaged, ...said }: Word): Page {
  const job = reasoned(page, one);
  const { id, stateVersion } = job;
  const known = page.book.get(id);
  const book = new Map(page.book);
  if (!note(book, job, said)) return touch(page, job, said.state, damaged);
  const now = book.get(id)!;
  const next = { ...page, book, jobs: new Map(page.jobs) };
  // Nobody could read what it says of this entry. So that can be something new, and somebody has to ask.
  const unclear = !!damaged && said.state === undefined;
  const news = !known || stateVersion > known.version || (!!now.torn && !known.torn) || unclear;
  const on = page.proofs.get(id);
  if (now.torn) next.jobs.set(id, neither(job));
  else if (unclear) { if (stateVersion > (known?.version ?? 0) || !page.jobs.has(id)) next.jobs.set(id, { id, kind: job.kind, state: 'checking', stateVersion }); next.asks = new Set(page.asks).add(id); }
  // The same word once more takes nothing away from what an answer said.
  else if (news || on === undefined || on === 'gone') next.jobs.set(id, page.local ? job : { ...bare(job), ...(damaged && { state: said.state! }) });
  if (!news) return touch(next, job, said.state, damaged);
  const after = disturbed(next, id);
  // Another version is not the one with the receipt that proves nothing.
  const proofs = on === 'unfit' ? new Map([...after.proofs].filter(([one]) => one !== id)) : after.proofs;
  return touch({ ...after, proofs }, job, said.state, damaged);
}
/** A saved undo or restore changed other entries too. The undo names its entry. Where nobody can read which one, or if it is saved at all, it can be any. */
function touch(page: Page, job: JobInSnapshot, state: JobInSnapshot['state'] | undefined, damaged?: Damaged): Page {
  const { id, kind, stateVersion, targetJobId = job.receipt?.targetJobId } = job;
  if (!damaged?.any && kind !== 'undo' && kind !== 'restore') return page;
  if (!state) return shaken(page, id);
  if (state !== 'saved' || stateVersion <= (page.ops.get(id) ?? 0)) return page;
  const next = { ...page, ops: new Map(page.ops).set(id, stateVersion) };
  return kind === 'undo' && targetJobId && !damaged?.any ? disturbed(next, targetJobId) : shaken(next, id);
}

/** The entry without its receipt, when its record grew too large after that one: what it shows is not the present any more. */
const told = (page: Page, job: JobInSnapshot): JobInSnapshot => (job.receipt?.changedRowKey !== undefined && isOld(page, job.receipt.changedRowKey, job.receipt.rev) ? bare(job) : job);

/** How an answer came. `at`: when its question went out. `late`: something happened since then, its time was over, or it is older than what is known. `fits`: does its receipt prove this entry? */
export interface Came { at: number; late?: boolean; fits: boolean }
const FINAL: ReadonlySet<string> = new Set(['saved', 'undone']);
/** An answer of the database. Only one in time proves, and only one to read_job: the answer to a call that makes a job is always `late`. */
export function answer(page: Page, job: JobAnswer, { at, late, fits }: Came): Page {
  if (job.shopId !== page.shopId) return page;
  const now = under(page, job.rightsVersion);
  const final = FINAL.has(job.state);
  // What an answer says under lower rights was written for what this person could see before, so its reason and its receipt are compared with nothing and not shown.
  const same = job.rightsVersion === now.rights && { reason: job.reason, ...(fits && job.receipt && { rest: textOf(job.receipt) }) };
  const heard = reasoned(now, same ? job : { ...job, reason: undefined });
  const said = word(now, heard, { state: job.state, ...same });
  if (late) return said;
  const { id } = job;
  const [asks, proofs] = [new Set(said.asks), new Map(said.proofs)];
  asks.delete(id);
  if (said.book.get(id)?.torn) return { ...said, asks };
  if (final) proofs.set(id, fits ? { at, ...(sure(page) && { plain: true as const }) } : 'unfit'); else proofs.delete(id);
  return { ...said, asks, proofs, jobs: new Map(said.jobs).set(id, final && fits ? told(said, heard) : bare(heard)) };
}

/** The shop does not have this number. So nothing that was heard of it counts any more, and the next word about it is the first one. */
export function forget(page: Page, id: string): Page {
  const without = <T>(all: ReadonlyMap<string, T>) => new Map([...all].filter(([one]) => one !== id));
  return { ...page, book: without(page.book), jobs: without(page.jobs), proofs: without(page.proofs), asks: new Set([...page.asks].filter((one) => one !== id)) };
}

/** The page under these rights. They only go up. Then the values go and every proof but one with its time, and what was unfit for the old ones can be right now. */
export function under(page: Page, rights: number): Page {
  if (!page.rights || rights <= page.rights) return rights <= page.rights ? page : { ...page, rights };
  // First the plain ones: after emptied() none is left to find.
  const next = emptied(renewed(page), { rights });
  return { ...next, proofs: new Map([...next.proofs].filter(([, on]) => on !== 'unfit')) };
}

/** A word of the line. In the practice copy it is the answer too. */
function named(page: Page, job: JobInSnapshot, said: Word): Page {
  const next = word(page, job, said);
  const known = next.book.get(job.id);
  if (!page.local || said.damaged || !FINAL.has(job.state) || known?.torn || known?.version !== job.stateVersion) return next;
  return { ...next, jobs: new Map(next.jobs).set(job.id, job), proofs: new Map(next.proofs).set(job.id, page.local(job) ? { at: Date.now(), plain: true } : 'unfit') };
}

/** unread = the words in it that are only a mark that nobody can tell, each with what could be read of it. */
export function receive(page: Page, e: LiveEvent, now: number, unread?: Unread): Page {
  const next = take(page, e, now, unread);
  // Also when a machine sends it by mistake, and nobody asks for it.
  return next.sees === 'no_screen' ? { ...next, screen: undefined, bytes: undefined, needFullScreen: false } : next;
}
function take(before: Page, e: LiveEvent, now: number, unread?: Unread): Page {
  if (e.shopId !== before.shopId || e.fence < before.fence) return before;
  if (e.fence === before.fence && e.seq <= before.seq) return before;
  const page = e.t === 'snapshot' ? under(before, e.rightsVersion) : before;
  const base = e.fence > page.fence && page.seq ? reconnect(page) : page;
  const gap = e.seq !== base.seq + 1;
  const needFullScreen = base.needFullScreen || (gap && !!base.screen);
  // What was lost in between can be about any entry. A new line begins with a number of its own.
  const next = { ...(gap && base.seq ? lost(base) : base), fence: e.fence, seq: e.seq, lastSignal: now, needFullScreen };
  // The receipt in a message is never read, but in the practice copy it is the proof.
  const said = (job: JobInSnapshot): Word => {
    const damaged = unread?.get(job);
    if (damaged) return { state: damaged.state, damaged };
    return { state: job.state, reason: next.live || e.t === 'snapshot' || next.local ? job.reason : undefined, ...(next.local && job.receipt && { rest: textOf(job.receipt) }) };
  };
  if (e.t === 'record' && e.op === 'too_large') {
    next.large = new Map(page.large).set('key' in e ? e.key : '', e.rev);
    next.jobs = new Map([...next.jobs].map(([id, job]) => [id, told(next, job)]));
  }
  if (e.t === 'snapshot') {
    // It is older than the page, so it is no picture of now. What it says of each entry is compared all the same.
    if (e.eventNo < page.eventNo || e.headRev < page.headRev) return doubtful(e.jobs.reduce((all, job) => named(all, job, said(job)), stirred(next)));
    const there = new Set(e.jobs.map((j) => j.id));
    // In the practice copy an entry that it does not name is not there at all: the storage did not take it, and nobody can be asked about it.
    const left = next.local ? [...next.jobs.values()].filter((job) => !there.has(job.id) && !settled(job)) : [];
    const now = renewed(left.reduce<Page>((all, job) => forget(all, job.id), next));
    // What the picture does not name is as it was, as far as anybody knows. In the line it is not any more, because the picture has all of those.
    const jobs = new Map([...now.jobs].map(([id, job]) => [id, there.has(id) || settled(job) ? job : { ...bare(job), state: 'checking' as const, queuePosition: undefined }]));
    const seen: Page = {
      ...now, jobs, asks: new Set([...now.book.keys()].filter((id) => !there.has(id) && !now.local)), live: true, headRev: e.headRev, eventNo: e.eventNo, power: e.power, paused: e.paused,
      lineReason: undefined, boxes: new Map(), needSnapshot: false,
      // While nobody listened a record can have changed or gone.
      records: gap || base.needSnapshot ? undefined : base.records,
    };
    // The list has the order of the newest picture.
    return e.jobs.reduce((all, job) => {
      const [list, was] = [new Map(all.jobs), all.jobs.get(job.id)];
      list.delete(job.id);
      return named({ ...all, jobs: was ? list.set(job.id, was) : list }, job, said(job));
    }, seen);
  }
  const heard = e.t === 'job' ? named(next, e, said(e)) : next;
  if (base.needSnapshot || gap) {
    const rev = e.t === 'record' ? e.rev : e.t === 'job' ? e.headRev : 0;
    return doubtful({ ...heard, headRev: Math.max(page.headRev, rev), needFullScreen: needFullScreen || !!base.screen || e.t === 'screen' });
  }
  switch (e.t) {
    case 'screen': return screenUpdate(next, e);
    case 'box': {
      const phases = new Map(page.boxes.get(e.jobId)).set(e.key, e.phase);
      return { ...next, boxes: new Map(page.boxes).set(e.jobId, phases) };
    }
    case 'job': return { ...heard, headRev: Math.max(page.headRev, e.headRev) };
    case 'power': { const to = { ...next, power: e.state }; return e.state === 'on' ? to : doubtful(to); }
    case 'keyboard': return { ...next, keyboard: e };
    case 'line': return { ...next, paused: e.paused, lineReason: e.reason };
    case 'record': {
      const records = 'key' in e ? new Map(page.records) : undefined;
      if (records && 'key' in e) { if (e.op === 'delete') records.delete(`${e.formId} ${e.key}`); else records.set(`${e.formId} ${e.key}`, e.rev); }
      return { ...next, headRev: Math.max(page.headRev, e.rev), records };
    }
    case 'bytes': return { ...next, bytes: { file: e.file, at: e.at, hex: e.hex } };
    case 'here': return next;
  }
}
