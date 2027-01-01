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
  /** By the number of a copy: the last record that it changed, as its form and what the shop calls it. */
  rows?: ReadonlyMap<number, string>;
  /** The records that are not in the shop any more, by the same name, with the number of the copy in which they went. */
  gone?: ReadonlyMap<string, number>;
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
