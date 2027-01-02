// Everything the page knows about the old computer, in one place. line.ts writes it, the page only reads it.
import type { ComponentType } from 'react';
import type { CutStatus, Form, JobInSnapshot, Key, RecordRow, ReceiptView, UndoPreview } from '@1994/contract';
import type { Ask, Question } from '../desk/history/asked';
import type { Tricks } from '../local/tricks';
import { emptied, initial, seeded, settled, type Page } from '../phone/page';
import type { Phone } from '../phone/says';
import type { Mine } from '../session';
import type { Language } from '../words';
import { parts } from './parts';

export { settled } from '../phone/page';

/** What the question needs of the phone. */
export interface Asks { now: Now; run(work: (line: Line) => Promise<unknown>): Promise<unknown> }
export interface Now {
  /** off = this build has no address of an old computer. resting = nobody looked at the page yet. */
  link: 'off' | 'resting' | 'opening' | 'open' | 'lost' | 'ended' | 'busy' | 'closed' | 'old';
  /** The visitor has a shop of their own. */
  shop: boolean;
  /** That shop. It stays here when the shop has ended, until the next one opens. */
  shopId?: string;
  /** What the machine and the database said. Nothing until the shop is open. */
  page: Page | null;
  /** Goes up each time that the page lets go of its shop: another shop, the end of one, the practice copy, another tab. What was asked for before counts no more. */
  epoch: number;
  /** Goes up each time that the values of the shop leave the page. Whatever holds one of them for itself lets go of it then. */
  gone: number;
  /** The shop confirmed the right to see them a moment ago: sight.ts. */
  valuesShown: boolean;
  /** False: another tab of this browser works. This one is quiet. */
  working: boolean;
  phone: Phone;
  /** While the practice copy runs: the shop in the cloud, and the versions that were heard there. An older word is not believed after the way back either. */
  left?: Pick<Now, 'page' | 'shopId'>;
  /** Entries that the shop refused to take at all, with its code. They were never typed. UNKNOWN: nobody could tell. */
  failed: ReadonlyMap<string, string>;
  /** Entries about which the shop did not answer three times in a row. */
  silent: ReadonlySet<string>;
  /** Entries that are only on this phone. One that went out and has no answer is not among them. */
  waiting: number;
  /** This visitor's last entries, the newest first. */
  mine: readonly Mine[];
  /** When the old computer was first asked for, while there is no picture yet. */
  askedAt?: number;
  /** Asked for, and nobody has said a word since then. */
  quietFrom?: number;
  /** False when this page may not see the old screen. */
  sees: boolean;
  /** The letters that stand in the box being typed now, read from the old screen. */
  typed?: string;
  /** What became of the last time somebody cut the power. */
  cut?: CutStatus['state'];
  /** What this tab asked of the shop: put back, undo and cut, the oldest first. */
  asks?: readonly Ask[];
  /** The shop cannot be reached since then. */
  lostAt?: number;
  /** The last that came from the shop was a no. It was reached, so nothing here may speak of the connection: cutOff. */
  refused: boolean;
  /** The copy in this browser: it starts, it runs, or why it did not. Nothing until somebody asked for it. */
  practice?: 'starting' | 'open' | NotStarted;
  /** Its form, when it takes less than the shop's own form. */
  form?: Form;
  /** Entries that this browser has written down together with their receipt. */
  stored?: ReadonlySet<string>;
  /** What the practice copy adds to what is said of an entry. title: it was saved, and its record does not stand in the kept book as it was saved.
   *  why: a person said that it is not there, and is asked once more. */
  fate?(id: string, lang: Language): { title?: string; why?: string } | undefined;
  /** The practice copy found something that it did not type, or could not look. Nothing is typed until a person answers the question with this number.
   *  kept: what was found is kept apart. usable: the shop can go on with it. under: how the page asks, if it asks under this entry.
   *  up: the entry that comes up by itself, so that the question is seen. */
  question?: { number: string; kept: boolean; usable: boolean; under(shown: string): ComponentType<{ phone: Asks }> | undefined; up(now: Now, shown: Mine | undefined, begun: boolean): string | undefined };
}
/** damaged = the kept book is not what was kept. elsewhere = another tab has it. broken = anything else, such as a file that did not come. */
export type NotStarted = 'damaged' | 'open_elsewhere' | 'full' | 'closed' | 'broken';

/** The connection is what is missing, and not the right to see something. */
export const cutOff = ({ link, refused }: Pick<Now, 'link' | 'refused'>) => link === 'lost' && !refused;

/** True while the old computer on this page runs in this browser and not in the cloud. */
export const practising = ({ phone }: Pick<Now, 'phone'>) => phone.mode === 'practice';

/** What the page can ask for. Every one of these goes to a real server. */
export interface Line {
  send(entry: Mine): Promise<void>;
  /** These three go out only while the question still stands. */
  cut(q: Question): Promise<void>;
  /** The old computer stands still while a person is asked about it, or goes on. Only the practice copy can do that. */
  hold?(on: boolean): void;
  takeKeyboard(): Promise<void>;
  giveKeyboard(): void;
  press(key: Key): void;
  find(formId: string, query: string): Promise<RecordRow[]>;
  /** What an undo would do. A machine makes that first, so this can take up to two minutes. The signal ends the waiting. */
  previewUndo(jobId: string, signal?: AbortSignal, shopId?: string): Promise<UndoPreview>;
  /** False: this preview is over, so the person has to see another one before anything goes. */
  undo(preview: UndoPreview, q?: Question): Promise<boolean>;
  restore(q: Question): Promise<void>;
  /** Asks once more what became of something that this tab asked. */
  lookAgain(id: string): Promise<void>;
  /** Asks for the present state again. */
  look(): void;
  /** Reads one job from the database now. False: this shop has no job with that number. */
  read(jobId: string): Promise<boolean>;
  /**
   * Asks again what became of an entry, and sends it once more with the same number when the shop does not have it.
   * `yes` = the person read that there can be two of it then, and wants it. Without it one that the shop had and forgot does not go.
   */
  ask(jobId: string, yes?: boolean): Promise<void>;
  /** The shop's files as they are now, name and bytes. Only the practice copy can give them so far. */
  files?(): [name: string, bytes: Uint8Array][];
  /** Ways to get in the way of an entry. Only the practice copy has them. The line to the cloud does not. */
  tricks?: Tricks;
  /** Goes on with the book as it was found, or with the last good one. Only the practice copy asks that. */
  choose?(book: 'found' | 'last', question: string): Promise<void>;
  /** Starts again after "busy", "closed" or the end of the shop. */
  again(): void;
  close(): void;
}

export const atRest = (connected: boolean, mine: readonly Mine[], waiting: number): Now => ({
  link: connected ? 'resting' : 'off', shop: false, page: null, epoch: 0, gone: 0, valuesShown: false, refused: false, working: true, failed: new Map(), silent: new Set(), phone: { mode: 'cloud' }, waiting, mine, sees: true,
});

/** The values of the shop go. Everything that is on its way goes on. */
export const hidden = (now: Now) => ({ gone: now.gone + 1, valuesShown: false, page: now.page && emptied(now.page), typed: undefined } satisfies Partial<Now>);
/**
 * The one place where a page lets go of a shop: another shop, the end of it, the practice copy or another tab. No value that it was told stays, and no
 * answer to a question from before comes in any more.
 */
export const letGo = (now: Now) => ({ ...hidden(now), epoch: now.epoch + 1, silent: new Set(), cut: undefined, asks: [], fate: undefined, question: undefined, refused: false } satisfies Partial<Now>);

/** The page let go meanwhile. That is no fault, so nobody is told. */
export class LetGo extends Error {}
/** The one gate for every answer: what was asked for before the page let go does not come in, and a quiet tab asks for nothing. */
export async function inEpoch<T>(store: Pick<NowStore, 'get'>, work: () => Promise<T>): Promise<T> {
  const { epoch } = store.get();
  const still = () => { const now = store.get(); if (now.epoch !== epoch || !now.working) throw new LetGo(); };
  still();
  try { return await work(); } finally { still(); }
}

/** The one source of truth. A very small store, so that the first page needs no library for it. */
export function openNow(first: Now) {
  let now = first;
  const heard = new Set<() => void>();
  const tell = () => { for (const run of heard) run(); };
  const drawn = new Map<string, readonly string[]>();
  return {
    get: () => now,
    /** The entries that are drawn now, the open one first. Only about these the shop is asked. Each place that draws some says so here, and says it is over with none. */
    drawn: () => [...new Set(['open', 'list'].flatMap((place) => drawn.get(place) ?? []).concat(...drawn.values()))],
    see(place: string, ids: readonly string[] = []) {
      if (ids.length) drawn.set(place, ids); else drawn.delete(place);
      tell();
    },
    set(change: Partial<Now>) {
      now = { ...now, ...change };
      tell();
    },
    subscribe(run: () => void) {
      heard.add(run);
      return () => void heard.delete(run);
    },
  };
}
export type NowStore = ReturnType<typeof openNow>;

/** An entry belongs to its shop and its number together. What another shop says under the same number is not about it. */
export const elsewhere = ({ page }: Pick<Now, 'page'>, entry: Pick<Mine, 'shopId'> | undefined) => !!page && !!entry?.shopId && entry.shopId !== page.shopId;
/** What is known of an entry stands on the page of its shop. When that one is over, or not open yet, it is what this phone wrote down. */
export const pageOf = (now: Pick<Now, 'page' | 'mine'>, id: string): Page => {
  const entry = now.mine.find((m) => m.id === id);
  return now.page && !elsewhere(now, entry) ? now.page : seeded(initial(entry?.shopId ?? ''), entry ? [entry] : []);
};
/** One job as we know it now. */
export const jobOf = (now: Pick<Now, 'page' | 'mine'>, id: string): JobInSnapshot | undefined => pageOf(now, id).jobs.get(id);
/** Is it over, so that nothing more is to come? Saved and Undone are over when an answer proved them. */
export const over = (now: Pick<Now, 'page' | 'mine'>, id: string) => {
  const job = jobOf(now, id);
  return settled(job) && (!['saved', 'undone'].includes(job!.state) || ![undefined, 'gone'].includes(pageOf(now, id).proofs.get(id) as undefined));
};

/**
 * May it leave the short list of this phone? An entry of a person only when it is surely saved or surely undone, or when the person saw it there or sent its words again. "It is not there" is no end: then its words are still wanted.
 * A wish without words of its own, like an undo, when it is over. The example always.
 */
export const mayLeave = (now: Pick<Now, 'page' | 'mine'>, entry: Mine) =>
  !!(entry.sample || entry.noted === 'there' || parts.twice?.sentAgain(now.mine, entry)) || (entry.of === undefined ? typeof pageOf(now, entry.id).proofs.get(entry.id) === 'object' : over(now, entry.id));

/** All that this phone knows itself: its entries behind their numbers, and the form they were written in. */
export const told = ({ mine, phone, form, stored, page }: Pick<Now, 'mine' | 'phone' | 'page' | 'form' | 'stored'>): Phone => ({
  ...phone, form, stored, behind: (id) => mine.find((m) => m.id === id && !elsewhere({ page }, m)),
});
/** The receipt that stands behind Saved or Undone, or none. Every receipt on a page was looked at when it came. */
export const provenBy = ({ page }: Pick<Now, 'page'>, job: JobInSnapshot | undefined): ReceiptView | undefined =>
  (job?.receipt && typeof page?.proofs.get(job.id) === 'object' ? (job.receipt as ReceiptView) : undefined);
/** The one behind Saved. */
export const savedBy = (now: Pick<Now, 'page'>, job: JobInSnapshot | undefined) => (job?.state === 'saved' ? provenBy(now, job) : undefined);

/** The box that the machine types into at this moment, and the job it is for. */
export function boxNow({ page }: Now): { jobId: string; key: string } | undefined {
  if (!page || page.needSnapshot) return undefined;
  for (const [jobId, boxes] of page.boxes) {
    if (page.jobs.get(jobId)?.state !== 'typing') continue;
    const key = [...boxes].findLast(([, phase]) => phase === 'started')?.[0];
    if (key) return { jobId, key };
  }
  return undefined;
}
