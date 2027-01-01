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
  /** Entries whose last word nobody could read, as they stand in `jobs`. The next readable word of the same version counts again. */
  unread: ReadonlyMap<string, JobInSnapshot>;
  /** Entries of which two different things were said under one version. Nobody can tell until a higher version comes. */
  torn: ReadonlyMap<string, number>;
  /** The number of what this person may see and do. Nothing that was said under another one stands here. 0: no picture yet. */
  rights: number;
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
    omitted: new Map(), unread: new Map(), torn: new Map(), rights: 0, paused: false, needSnapshot: true, needFullScreen: false,
  };
}

/** The boxes of a receipt by their keys, and its notes by file, key and index. In which order they came says nothing. */
const sorted = <T>(all: readonly T[], by: (one: T) => string) => [...all].sort((a, b) => (by(a) < by(b) ? -1 : 1));
const inOrder = (r: JobInSnapshot['receipt']) => r && { ...r, fields: sorted(r.fields, (f) => f.key), hidden: [...r.hidden].sort(), notInIndex: r.notInIndex && sorted(r.notInIndex, (n) => JSON.stringify([n.file, n.key, n.index])) };
const contentOf = ({ state, reason, receipt }: JobInSnapshot) => JSON.stringify([state, reason, inOrder(receipt)]);
/** One version of an entry has one content: its state, its reason and its receipt. Only the place of a waiting entry moves without a new version. */
export const sameContent = (a: JobInSnapshot, b: JobInSnapshot) => contentOf(a) === contentOf(b);
/** What is left of an entry when two words about one version speak against each other. */
export const neither = ({ id, kind, stateVersion }: JobInSnapshot): JobInSnapshot => ({ id, kind, state: 'unsure', stateVersion });
