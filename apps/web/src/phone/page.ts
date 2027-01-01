// What a page knows of one shop, before anybody said a word. The part that listens is in store.ts, and it comes with the line.
import type { JobInSnapshot, LiveEvent, Power, Rows } from '@1994/contract';
import { raise, type Proofs } from './proofs';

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

export const OVER: ReadonlySet<string> = new Set(['saved', 'refused', 'conflict', 'unsure', 'set_aside', 'undone', 'dropped']);
/** Was this record read before it grew too large to be told? Then that is not the present any more. */
export const isOld = (page: Pick<Page, 'large'> | null, key: string, at = Infinity) => !!page && at < Math.max(page.large.get(key) ?? 0, page.large.get('') ?? 0);
export const settled = (job: JobInSnapshot | undefined) => !!job && OVER.has(job.state);

export interface Page {
  shopId: string;
  fence: number;
  seq: number;
  headRev: number;
  /** Up to this version of the book every change is known together with what it did to the jobs. NaN: something was lost, so nobody knows before the next picture. */
  toldRev: number;
  eventNo: number;
  jobs: ReadonlyMap<string, JobInSnapshot>;
  /** What was heard of each entry, also of one that is in no list any more. Every word goes through it, whatever its way: proofs.ts. */
  book: Proofs;
  /** The number of what this person may see and do here. Nothing that was said under another one stands on the page. 0: nobody named it yet. */
  rights: number;
  /** How many words came in that can be about every entry: the pictures, and what nobody could read. And how many about each one. An answer to a question from before the newest word is late. */
  forAll: number;
  words: ReadonlyMap<string, number>;
  /** A message or a picture of an older book than this says nothing new about an entry: the version of the last undo or restore that changed it. `floor` is for every entry without a number of its own. */
  floors: ReadonlyMap<string, number>;
  floor: number;
  /** Under which one the machine talks on this line. It says so in each picture and nowhere else. */
  lineRights: number;
  /** Records that have grown too large to be told, by their number, and since which version of the book. '' is every record of the form. */
  large: ReadonlyMap<string, number>;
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
  /** What the door said that this person may see. The pictures and the bytes of the shop are only for those who see everything. */
  sees?: 'everything' | 'no_screen';
  needFullScreen: boolean;
}

export function initial(shopId: string): Page {
  return {
    shopId, fence: 0, seq: 0, headRev: 0, toldRev: 0, eventNo: 0, jobs: new Map(), boxes: new Map(),
    book: new Map(), large: new Map(), rights: 0, lineRights: 0, forAll: 0, words: new Map(), floors: new Map(), floor: 0, paused: false, needSnapshot: true, needFullScreen: false,
  };
}

/**
 * The page of a shop after it let go of everything that it was told. What is known of the versions stays, so an older word is not believed later.
 * `now`: what this person may see from here on. `keeps`: the entries whose state stays as long as it is no Saved and no Undone. Those two need a receipt.
 */
export const emptied = (page: Page, now: Partial<Pick<Page, 'sees' | 'rights'>> = {}, keeps = (_id: string) => false): Page => ({
  ...initial(page.shopId), sees: page.sees, rights: page.rights, forAll: page.forAll, words: page.words, floors: page.floors, floor: page.floor, ...now, fence: page.fence, headRev: page.headRev, eventNo: page.eventNo, power: page.power, book: raise(page.book),
  jobs: new Map([...page.jobs].filter(([id, job]) => keeps(id) && !settled(job))),
});
