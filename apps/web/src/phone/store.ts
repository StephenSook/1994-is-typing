import type { JobInSnapshot, LiveEvent, Power, Rows } from '@1994/contract';

type EventOf<T> = Extract<LiveEvent, { t: T }>;
type Screen = {
  rows: Rows;
  cols: 80;
  frame: number;
  cells: Uint8Array;
  colours: Uint8Array;
  cursor: [number, number];
  table: string;
};

export interface Page {
  shopId: string;
  fence: number;
  seq: number;
  headRev: number;
  eventNo: number;
  jobs: ReadonlyMap<string, JobInSnapshot>;
  omitted: ReadonlyMap<string, number>;
  boxes: ReadonlyMap<string, ReadonlyMap<string, EventOf<'box'>['phase']>>;
  keyboard?: EventOf<'keyboard'>;
  power?: Power;
  paused: boolean;
  lineReason?: string;
  lastSignal?: number;
  screen?: Screen;
  /** The last bytes that changed in the shop's file, with the place where they are. */
  bytes?: Pick<EventOf<'bytes'>, 'file' | 'at' | 'hex'>;
  needSnapshot: boolean;
  needFullScreen: boolean;
}

export function initial(shopId: string): Page {
  return {
    shopId, fence: 0, seq: 0, headRev: 0, eventNo: 0, jobs: new Map(), boxes: new Map(),
    omitted: new Map(), paused: false, needSnapshot: true, needFullScreen: false,
  };
}

// Sequence numbers restart on every connection. Keep job versions across connections.
export function reconnect(page: Page): Page {
  return { ...page, seq: 0, needSnapshot: true, keyboard: undefined, needFullScreen: page.needFullScreen || !!page.screen };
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

function latest(old: JobInSnapshot | undefined, next: JobInSnapshot) {
  if (!old || old.stateVersion < next.stateVersion) return next;
  // Other jobs moving can change position without changing this job's state.
  if (old.stateVersion === next.stateVersion && old.state === 'waiting' && next.state === 'waiting') return next;
  return old;
}

export function receive(page: Page, e: LiveEvent, now: number): Page {
  if (e.shopId !== page.shopId || e.fence < page.fence) return page;
  if (e.fence === page.fence && e.seq <= page.seq) return page;
  const base = e.fence > page.fence ? reconnect(page) : page;
  const gap = e.seq !== base.seq + 1;
  const needFullScreen = base.needFullScreen || (gap && !!base.screen);
  const next = { ...base, fence: e.fence, seq: e.seq, lastSignal: now, needFullScreen };
  if (e.t === 'snapshot') {
    if (e.eventNo < page.eventNo || e.headRev < page.headRev) return { ...next, needSnapshot: true };
    // Keep only version numbers for jobs that fell out of the snapshot.
    const omitted = new Map(page.omitted);
    for (const job of page.jobs.values()) omitted.set(job.id, job.stateVersion);
    const jobs = new Map<string, JobInSnapshot>();
    for (const job of e.jobs) {
      if ((page.omitted.get(job.id) ?? 0) > job.stateVersion) continue;
      jobs.set(job.id, latest(jobs.get(job.id) ?? page.jobs.get(job.id), job));
      omitted.delete(job.id);
    }
    return {
      ...next, headRev: e.headRev, eventNo: e.eventNo, power: e.power, paused: e.paused,
      lineReason: undefined, boxes: new Map(), jobs, omitted, needSnapshot: false,
    };
  }
  if (base.needSnapshot || gap) {
    return { ...next, needSnapshot: true, needFullScreen: needFullScreen || !!base.screen || e.t === 'screen' };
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
      if (e.state === 'saved' && e.headRev < page.headRev) return { ...next, needSnapshot: true };
      // A restore or undo can also change jobs we have not heard about yet.
      const needSnapshot = e.state === 'saved' && (e.kind === 'restore' || e.kind === 'undo');
      return { ...next, jobs: new Map(page.jobs).set(e.id, job), headRev: Math.max(page.headRev, e.headRev), needSnapshot };
    }
    case 'power': return { ...next, power: e.state, needSnapshot: e.state !== 'on' };
    case 'keyboard': return { ...next, keyboard: e };
    case 'line': return { ...next, paused: e.paused, lineReason: e.reason };
    case 'record': return { ...next, headRev: Math.max(page.headRev, e.rev) };
    case 'bytes': return { ...next, bytes: { file: e.file, at: e.at, hex: e.hex } };
    case 'here': return next;
  }
}
