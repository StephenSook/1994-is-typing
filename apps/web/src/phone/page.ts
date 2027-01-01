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

export interface Page {
  shopId: string;
  fence: number;
  seq: number;
  headRev: number;
  eventNo: number;
  jobs: ReadonlyMap<string, JobInSnapshot>;
  omitted: ReadonlyMap<string, number>;
  /** The records that the live line named without a gap up to now, as their form and key, with the copy that changed them last. One that went is not among them. */
  records?: ReadonlyMap<string, number>;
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

/** The highest version of each job that this page heard of, whatever comes late. */
export const highest = (known: ReadonlyMap<string, number>, jobs: Iterable<JobInSnapshot>) => {
  const all = new Map(known);
  for (const { id, stateVersion } of jobs) all.set(id, Math.max(stateVersion, all.get(id) ?? 0));
  return all;
};

/** Only the numbers stay, so that nothing older is believed later. */
export function forgotten({ shopId, fence, seq, headRev, eventNo, omitted, jobs, lastSignal }: Page): Page {
  return { ...initial(shopId), fence, seq, headRev, eventNo, omitted: highest(omitted, jobs.values()), lastSignal };
}
