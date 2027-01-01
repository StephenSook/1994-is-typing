import type { JobInSnapshot, LiveEvent } from '@1994/contract';
import { initial, type EventOf, type Page } from './page';

export { initial, type Page };

// Sequence numbers restart on every connection. Keep job versions across connections.
export function reconnect(page: Page): Page {
  return { ...page, seq: 0, needSnapshot: true, keyboard: undefined, needFullScreen: page.needFullScreen || !!page.screen };
}

/** Another right to see. Everything that was told under the one before goes. The versions stay, so an older picture is not believed later. */
export const seenBy = (page: Page, sees: Page['sees']): Page => ({
  ...initial(page.shopId), sees, fence: page.fence, headRev: page.headRev, eventNo: page.eventNo, power: page.power, omitted: highest(page.omitted, page.jobs.values()),
});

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

/** For one message. A whole picture is taken as it is, unless it is behind: what it no longer shows is no longer shown. */
function latest(old: JobInSnapshot | undefined, next: JobInSnapshot) {
  if (!old || old.stateVersion < next.stateVersion) return next;
  // Other jobs moving can change position without changing this job's state.
  if (old.stateVersion === next.stateVersion && old.state === 'waiting' && next.state === 'waiting') return next;
  return old;
}

/** The highest version of each job that this page heard of, whatever comes late. */
export const highest = (known: ReadonlyMap<string, number>, jobs: Iterable<JobInSnapshot>) => {
  const all = new Map(known);
  for (const { id, stateVersion } of jobs) all.set(id, Math.max(stateVersion, all.get(id) ?? 0));
  return all;
};

const changesOthers = ({ kind }: JobInSnapshot) => kind === 'restore' || kind === 'undo';

export function receive(page: Page, e: LiveEvent, now: number): Page {
  const next = take(page, e, now);
  // Also when a machine sends it by mistake, and nobody asks for it.
  return next.sees === 'no_screen' ? { ...next, screen: undefined, bytes: undefined, needFullScreen: false } : next;
}
function take(page: Page, e: LiveEvent, now: number): Page {
  if (e.shopId !== page.shopId || e.fence < page.fence) return page;
  if (e.fence === page.fence && e.seq <= page.seq) return page;
  const base = e.fence > page.fence ? reconnect(page) : page;
  const gap = e.seq !== base.seq + 1;
  const needFullScreen = base.needFullScreen || (gap && !!base.screen);
  const next = { ...base, fence: e.fence, seq: e.seq, lastSignal: now, needFullScreen };
  if (e.t === 'snapshot') {
    if (e.eventNo < page.eventNo || e.headRev < page.headRev) return { ...next, needSnapshot: true };
    // Keep only version numbers for jobs that fell out of the snapshot.
    const omitted = highest(page.omitted, page.jobs.values());
    const jobs = new Map<string, JobInSnapshot>();
    for (const job of e.jobs) {
      if ((page.omitted.get(job.id) ?? 0) > job.stateVersion) continue;
      const old = jobs.get(job.id) ?? page.jobs.get(job.id);
      jobs.set(job.id, old && old.stateVersion > job.stateVersion ? old : job);
      omitted.delete(job.id);
    }
    return {
      ...next, headRev: e.headRev, eventNo: e.eventNo, power: e.power, paused: e.paused,
      lineReason: undefined, boxes: new Map(), jobs, omitted, needSnapshot: false,
      // While nobody listened a record can have gone.
      records: gap || base.needSnapshot ? undefined : base.records,
    };
  }
  if (base.needSnapshot || gap) {
    const late = { ...next, needSnapshot: true, needFullScreen: needFullScreen || !!base.screen || e.t === 'screen' };
    // Nothing is said from it before the new picture. But its version is known now, so an older picture cannot bring back what was before it.
    const known = e.t === 'job' ? { ...late, omitted: highest(page.omitted, [e]) } : late;
    // An undo names itself and not what it took back, and a record names no entry at all. After those every picture of an older book is too old.
    const rev = e.t === 'record' ? e.rev : e.t === 'job' && e.state === 'saved' && changesOthers(e) ? e.headRev : 0;
    return { ...known, headRev: Math.max(page.headRev, rev) };
  }
  switch (e.t) {
    case 'screen': return screenUpdate(next, e);
    case 'box': {
      const phases = new Map(page.boxes.get(e.jobId)).set(e.key, e.phase);
      return { ...next, boxes: new Map(page.boxes).set(e.jobId, phases) };
    }
    case 'job': {
      const old = page.jobs.get(e.id);
      const job = latest(old, e);
      if (job === old || e.stateVersion <= (page.omitted.get(e.id) ?? 0)) return next;
      if (e.state === 'saved' && e.headRev < page.headRev) return { ...next, needSnapshot: true, omitted: highest(page.omitted, [e]) };
      // A restore or undo can also change jobs we have not heard about yet.
      const needSnapshot = e.state === 'saved' && changesOthers(e);
      return { ...next, jobs: new Map(page.jobs).set(e.id, job), headRev: Math.max(page.headRev, e.headRev), needSnapshot };
    }
    case 'power': return { ...next, power: e.state, needSnapshot: e.state !== 'on' };
    case 'keyboard': return { ...next, keyboard: e };
    case 'line': return { ...next, paused: e.paused, lineReason: e.reason };
    case 'record': {
      const records = new Map(page.records);
      if (e.op === 'delete') records.delete(`${e.formId} ${e.key}`); else records.set(`${e.formId} ${e.key}`, e.rev);
      return { ...next, headRev: Math.max(page.headRev, e.rev), records };
    }
    case 'bytes': return { ...next, bytes: { file: e.file, at: e.at, hex: e.hex } };
    case 'here': return next;
  }
}
