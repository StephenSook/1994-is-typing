// What a page knows of one shop, before anybody said a word. The part that listens is in store.ts, and it comes with the line.
import type { JobInSnapshot, LiveEvent, Power, Rows } from '@1994/contract';
import { raise, type On, type Proofs } from './proofs';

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
  eventNo: number;
  jobs: ReadonlyMap<string, JobInSnapshot>;
  /** What was heard of each entry, also of one that is in no list any more. Every word goes through it, whatever its way: proofs.ts. */
  book: Proofs;
  /** The number of what this person may see and do here. Nothing that was said under another one stands on the page. 0: nobody named it yet. */
  rights: number;
  /** What stands behind each Saved and each Undone. */
  proofs: ReadonlyMap<string, On>;
  /** Entries that the last picture did not name, or of which a word could not be read. Only an answer can tell what became of them. */
  asks: ReadonlySet<string>;
  /** How often every entry was disturbed, and how often each one. An answer to a question from before that is late. */
  forAll: number;
  words: ReadonlyMap<string, number>;
  /** This line has brought its first picture, and it has not ended. */
  live: boolean;
  /** Each undo and each restore that was heard as saved, with its version. It disturbs the others once for each version, also after a restart. */
  ops: ReadonlyMap<string, number>;
  /** The entries of this person. What is known of them is no value of the shop, so it stays when those go. */
  own: (id: string) => boolean;
  /** The book is in this browser, and the worker that keeps it is at the other end of the line. So its words prove, when this says that the receipt fits. Only practiceLine.ts gives it, and no message can. */
  local?: (job: JobInSnapshot) => boolean;
  /** Records that have grown too large to be told, by their number, and since which version of the book. '' is every record of the form. */
  large: ReadonlyMap<string, number>;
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
  /** What the door said that this person may see. The pictures and the bytes of the shop are only for those who see everything. */
  sees?: 'everything' | 'no_screen';
  needFullScreen: boolean;
}

export function initial(shopId: string): Page {
  return {
    shopId, fence: 0, seq: 0, headRev: 0, eventNo: 0, jobs: new Map(), boxes: new Map(), book: new Map(), proofs: new Map(), asks: new Set(), ops: new Map(), live: false, own: () => false,
    large: new Map(), rights: 0, forAll: 0, words: new Map(), paused: false, needSnapshot: true, needFullScreen: false,
  };
}

/**
 * May Saved and Undone stand there without their time? Only on a line that is open and whose picture is not missing: docs/plan/CONTRACT.md, rule 12. live.ts
 * gives up a line that said nothing for too long.
 */
export const sure = (page: Page) => page.live && !page.needSnapshot;
/**
 * From here on the picture is missing. This is the one place that says so, and in the same step every proof goes back to its time: the line ended or said
 * nothing, the network or the right went, somebody slept, or something was lost. Only an answer in time to a later question gives the plain word back.
 */
export const doubtful = (page: Page): Page => ({ ...page, needSnapshot: true, proofs: new Map([...page.proofs].map(([id, on]) => [id, typeof on === 'object' ? { at: on.at } : on])) });

/** A job without what came out of the book. */
export const bare = ({ receipt: _, receiptTooLarge: __, ...job }: JobInSnapshot): JobInSnapshot => job;

/**
 * The page of a shop without the values that it was told. What is known of the versions and the proofs stays, so an older word is not believed later, and
 * so does what the shop said of the entries of this person. `now`: what this person may see from here on.
 */
export const emptied = (page: Page, now: Partial<Pick<Page, 'sees' | 'rights'>> = {}): Page => doubtful({
  ...page, ...now, boxes: new Map(), large: new Map(), records: undefined, keyboard: undefined, paused: false, lineReason: undefined, screen: undefined, bytes: undefined,
  needFullScreen: false, book: raise(page.book), jobs: new Map([...page.jobs].filter(([id]) => page.own(id)).map(([id, job]) => [id, bare(job)])),
});

/** What this phone wrote down about one of its entries: no value of the book is in it. */
export interface Heard { version: number; state?: JobInSnapshot['state']; torn?: true; on?: On }
export const heardOf = ({ book, proofs }: Page, id: string): Heard | undefined => {
  const [known, on] = [book.get(id), proofs.get(id)];
  return known && { version: known.version, ...(known.torn ? { torn: true } : { state: known.state }), ...(on && { on: typeof on === 'object' ? { at: on.at } : on }) };
};
/** Puts it back, after a restart or for an entry of a shop that is over. What the page knows that is newer counts. */
export function seeded(page: Page, entries: readonly { id: string; kind: JobInSnapshot['kind']; heard?: Heard }[]): Page {
  const [book, jobs, proofs] = [new Map(page.book), new Map(page.jobs), new Map(page.proofs)];
  for (const { id, kind, heard } of entries) {
    const known = book.get(id);
    if (!heard || (known && (known.version > heard.version || (known.torn && known.version === heard.version)))) continue;
    const { version, state, torn, on } = heard;
    book.set(id, torn ? { version, torn } : { ...(known?.version === version && known), version, state });
    jobs.set(id, { id, kind, state: torn ? 'unsure' : state ?? 'checking', stateVersion: version });
    if (on) proofs.set(id, on); else proofs.delete(id);
  }
  return { ...page, book, jobs, proofs };
}
