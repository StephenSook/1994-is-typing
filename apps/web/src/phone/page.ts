// What a page knows of one shop, before anybody said a word. The part that listens is in store.ts, and it comes with the line.
import type { JobInSnapshot, LiveEvent, Power, Rows } from '@1994/contract';

export type EventOf<T> = Extract<LiveEvent, { t: T }>;
type Screen = {
  rows: Rows;
  cols: 80;
  frame: number;
  cells: Uint8Array;
  colours: Uint8Array;
  cursor: [number, number];
  table: string;
};

const OVER: ReadonlySet<string> = new Set(['saved', 'refused', 'conflict', 'unsure', 'set_aside', 'undone', 'dropped']);
export const settled = (job: JobInSnapshot | undefined) => !!job && OVER.has(job.state);

export interface Page {
  shopId: string;
  fence: number;
  seq: number;
  headRev: number;
  /** Up to this version of the book every change is known together with what it did to the jobs. */
  toldRev: number;
  eventNo: number;
  jobs: ReadonlyMap<string, JobInSnapshot>;
  omitted: ReadonlyMap<string, number>;
  /** Entries whose last word nobody could read, as they stand in `jobs`. The next readable word of the same version counts again. */
  unread: ReadonlyMap<string, JobInSnapshot>;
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
  /** Only the connection is why: nothing that was said can be wrong by it. So what was proven stays proven until somebody says something newer. */
  away?: boolean;
  /** What the door said that this person may see. The pictures and the bytes of the shop are only for those who see everything. */
  sees?: 'everything' | 'no_screen';
  needFullScreen: boolean;
}

export function initial(shopId: string): Page {
  return {
    shopId, fence: 0, seq: 0, headRev: 0, toldRev: 0, eventNo: 0, jobs: new Map(), boxes: new Map(),
    omitted: new Map(), unread: new Map(), paused: false, needSnapshot: true, needFullScreen: false,
  };
}

/** The highest version of each job that this page heard of, whatever comes late. */
export const highest = (known: ReadonlyMap<string, number>, jobs: Iterable<JobInSnapshot>) => {
  const all = new Map(known);
  for (const { id, stateVersion } of jobs) all.set(id, Math.max(stateVersion, all.get(id) ?? 0));
  return all;
};

/** The page of a shop after it let go of everything that it was told. The versions stay, so an older picture is not believed later. */
export const emptied = (page: Page, sees = page.sees): Page => ({
  ...initial(page.shopId), sees, fence: page.fence, headRev: page.headRev, eventNo: page.eventNo, power: page.power, omitted: highest(page.omitted, page.jobs.values()),
});
