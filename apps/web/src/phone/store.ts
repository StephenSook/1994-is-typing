import type { JobInSnapshot, LiveEvent } from '@1994/contract';
import './match';
import { highest, initial, settled, type EventOf, type Page } from './page';

export { initial, type Page };

/** Sequence numbers restart on every connection. What was said about the jobs stays. */
export function reconnect(page: Page): Page {
  return { ...page, seq: 0, needSnapshot: true, away: page.away || !page.needSnapshot, keyboard: undefined, needFullScreen: page.needFullScreen || !!page.screen };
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

/**
 * The one rule for two words about one job. The newer version counts. A repeated version cannot change the state, and of two the one that shows less
 * counts, because the other one is from a time when this person could see more.
 */
function latest(page: Page, next: JobInSnapshot, unread = false): JobInSnapshot | undefined {
  const old = page.jobs.get(next.id);
  if ((page.omitted.get(next.id) ?? 0) > next.stateVersion || (old && old.stateVersion > next.stateVersion)) return old;
  // Nobody can read what the machine says now, or nobody could read what it said before.
  if (!old || old.stateVersion < next.stateVersion || unread || page.unread.has(next.id)) return next;
  return next.state !== old.state || (old.receipt?.hidden && next.receipt && !next.receipt.hidden) ? old : next;
}

/** An answer of the database goes into the same list as what the machine says. */
export function answer(page: Page, job: JobInSnapshot): Page {
  const next = latest(page, job);
  if (!next || next === page.jobs.get(job.id)) return page;
  const jobs = new Map(page.jobs).set(job.id, next);
  const omitted = new Map(page.omitted);
  omitted.delete(job.id);
  return { ...page, jobs, omitted, unread: notRead(jobs, [...page.unread.keys()].filter((id) => id !== job.id)) };
}

const changesOthers = ({ kind }: JobInSnapshot) => kind === 'restore' || kind === 'undo';

/** A newer word is there, and it cannot be used. So the one before it is over, and of both only the version is known. */
const outdated = (page: Page, job: JobInSnapshot): Page => {
  const older = (page.jobs.get(job.id)?.stateVersion ?? Infinity) < job.stateVersion;
  return { ...page, omitted: highest(page.omitted, [job]), ...(older && { jobs: new Map([...page.jobs].filter(([id]) => id !== job.id)) }) };
};

/** Which of these entries nobody can read. */
const notRead = (jobs: ReadonlyMap<string, JobInSnapshot>, known: Iterable<string>) => new Map([...known].flatMap((id) => (jobs.has(id) ? [[id, jobs.get(id)!] as const] : [])));

/** unread = the entries in it that are only a mark that nobody can tell. */
export function receive(page: Page, e: LiveEvent, now: number, unread?: ReadonlySet<string>): Page {
  const next = take(page, e, now, unread);
  // Also when a machine sends it by mistake, and nobody asks for it.
  return next.sees === 'no_screen' ? { ...next, screen: undefined, bytes: undefined, needFullScreen: false } : next;
}
function take(page: Page, e: LiveEvent, now: number, unread?: ReadonlySet<string>): Page {
  if (e.shopId !== page.shopId || e.fence < page.fence) return page;
  if (e.fence === page.fence && e.seq <= page.seq) return page;
  const base = e.fence > page.fence ? reconnect(page) : page;
  const gap = e.seq !== base.seq + 1;
  const needFullScreen = base.needFullScreen || (gap && !!base.screen);
  const next = { ...base, fence: e.fence, seq: e.seq, lastSignal: now, needFullScreen };
  if (e.t === 'snapshot') {
    if (e.eventNo < page.eventNo || e.headRev < page.headRev) return { ...next, needSnapshot: true };
    // A job that the picture does not name is as it was. Only when the book went on, or the job was still on its way, nobody knows: then its version stays, and it is asked about.
    const omitted = highest(page.omitted, page.jobs.values());
    const jobs = new Map<string, JobInSnapshot>();
    const named = new Set(e.jobs.map((j) => j.id));
    const same = e.headRev === page.toldRev;
    for (const job of [...[...page.jobs.values()].filter((j) => !named.has(j.id) && same && settled(j)), ...e.jobs]) {
      const word = latest(page, job, unread?.has(job.id));
      if (!word || word.stateVersion < (jobs.get(job.id)?.stateVersion ?? 0)) continue;
      jobs.set(job.id, word);
      omitted.delete(job.id);
    }
    return {
      ...next, headRev: e.headRev, toldRev: e.headRev, eventNo: e.eventNo, power: e.power, paused: e.paused,
      lineReason: undefined, boxes: new Map(), jobs, omitted, unread: notRead(jobs, unread ?? []), needSnapshot: false, away: undefined,
    };
  }
  if (base.needSnapshot || gap) {
    const late = { ...next, needSnapshot: true, needFullScreen: needFullScreen || !!base.screen || e.t === 'screen' };
    // Nothing is said from it before the new picture. But its version is known now, so an older picture cannot bring back what was before it.
    const known = e.t === 'job' ? outdated(late, e) : late;
    // An undo names itself and not what it took back, and a record names no entry at all. After those every picture of an older book is too old.
    const rev = e.t === 'record' ? e.rev : e.t === 'job' && e.state === 'saved' && changesOthers(e) ? e.headRev : 0;
    return { ...known, headRev: Math.max(page.headRev, rev), away: base.needSnapshot && base.away && rev <= page.toldRev };
  }
  switch (e.t) {
    case 'screen': return screenUpdate(next, e);
    case 'box': {
      const phases = new Map(page.boxes.get(e.jobId)).set(e.key, e.phase);
      return { ...next, boxes: new Map(page.boxes).set(e.jobId, phases) };
    }
    case 'job': {
      const old = page.jobs.get(e.id);
      const job = latest(page, e, !!unread);
      if (!job || job === old) return next;
      if (e.state === 'saved' && e.headRev < page.headRev) return { ...next, needSnapshot: true, away: undefined, omitted: highest(page.omitted, [e]) };
      // A restore or undo can also change jobs we have not heard about yet. And when the book is more than one step further, nobody told what was between.
      const needSnapshot = e.state === 'saved' && changesOthers(e);
      const jobs = new Map(page.jobs).set(e.id, job);
      const still = [...page.unread.keys()].filter((id) => id !== e.id);
      return { ...next, jobs, unread: notRead(jobs, unread ? [...still, e.id] : still), headRev: Math.max(page.headRev, e.headRev), ...(e.state === 'saved' && !needSnapshot && e.headRev === page.toldRev + 1 && { toldRev: e.headRev }), needSnapshot };
    }
    case 'power': return { ...next, power: e.state, needSnapshot: e.state !== 'on', away: e.state !== 'on' || undefined };
    case 'keyboard': return { ...next, keyboard: e };
    case 'line': return { ...next, paused: e.paused, lineReason: e.reason };
    case 'record': return { ...next, headRev: Math.max(page.headRev, e.rev) };
    case 'bytes': return { ...next, bytes: { file: e.file, at: e.at, hex: e.hex } };
    case 'here': return next;
  }
}
