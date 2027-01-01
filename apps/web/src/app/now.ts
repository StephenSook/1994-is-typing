// Everything the page knows about the old computer, in one place. line.ts writes it, the page only reads it.
import type { CutStatus, Form, JobInSnapshot, Key, RecordRow, ReceiptView, UndoPreview } from '@1994/contract';
import { proofOf, type Behind } from '../phone/proof';
import { emptied, type Page } from '../phone/page';
import { neither } from '../phone/proofs';
import type { Phone } from '../phone/says';
import type { Mine } from '../session';
import type { Seen } from './seen';

export { settled } from '../phone/page';

export interface Now {
  /** off = this build has no address of an old computer. resting = nobody looked at the page yet. */
  link: 'off' | 'resting' | 'opening' | 'open' | 'lost' | 'ended' | 'busy' | 'closed' | 'old';
  /** The visitor has a shop of their own. */
  shop: boolean;
  /** That shop. It stays here when the shop has ended, until the next one opens. */
  shopId?: string;
  /** What the machine and the database said. Nothing until the shop is open. */
  page: Page | null;
  /** Goes up each time that the page lets go of what it was told: another shop, the end of one, another right to see, another tab. What was asked for before counts no more. */
  epoch: number;
  /** False: another tab of this browser works. This one is quiet. */
  working: boolean;
  phone: Phone;
  /** While the practice copy runs: the shop in the cloud, and the versions that were heard there. An older word is not believed after the way back either. */
  left?: Pick<Now, 'page' | 'shopId'>;
  /** Entries that the shop refused to take at all, with its code. They were never typed. UNKNOWN: nobody could tell. */
  failed: ReadonlyMap<string, string>;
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
  /** The shop cannot be reached since then. */
  lostAt?: number;
  /** The copy in this browser: it starts, it runs, or why it did not. Nothing until somebody asked for it. */
  practice?: 'starting' | 'open' | NotStarted;
  /** Its form, when it takes less than the shop's own form. */
  form?: Form;
  /** Entries that this browser has written down together with their receipt. */
  stored?: ReadonlySet<string>;
}
/** damaged = the kept book is not what was kept. elsewhere = another tab has it. broken = anything else, such as a file that did not come. */
export type NotStarted = 'damaged' | 'open_elsewhere' | 'full' | 'closed' | 'broken';

/** True while the old computer on this page runs in this browser and not in the cloud. */
export const practising = ({ phone }: Pick<Now, 'phone'>) => phone.mode === 'practice';

/** What the page can ask for. Every one of these goes to a real server. */
export interface Line {
  send(entry: Mine): Promise<void>;
  cut(): Promise<void>;
  takeKeyboard(): Promise<void>;
  giveKeyboard(): void;
  press(key: Key): void;
  find(formId: string, query: string): Promise<RecordRow[]>;
  /** What an undo would do. A machine makes that first, so this can take up to two minutes. The signal ends the waiting. */
  previewUndo(jobId: string, signal?: AbortSignal): Promise<UndoPreview>;
  undo(preview: UndoPreview): Promise<void>;
  /** Puts the copy `rev` back, over the book that the person saw at the question. */
  restore(asked: Seen & { rev: number }): Promise<void>;
  /** Asks for the present state again. */
  look(): void;
  /** Reads one job from the database now. False: this shop has no job with that number. */
  read(jobId: string): Promise<boolean>;
  /** Asks again what became of an entry, and sends it once more with the same number when the shop does not have it. */
  ask(jobId: string): Promise<void>;
  /** The shop's files as they are now, name and bytes. Only the practice copy can give them so far. */
  files?(): [name: string, bytes: Uint8Array][];
  /** Starts again after "busy", "closed" or the end of the shop. */
  again(): void;
  close(): void;
}

export const atRest = (connected: boolean, mine: readonly Mine[], waiting: number): Now => ({
  link: connected ? 'resting' : 'off', shop: false, page: null, epoch: 0, working: true, failed: new Map(), phone: { mode: 'cloud' }, waiting, mine, sees: true,
});

/**
 * The one place where a page lets go of a shop: another shop, the end of it, the practice copy, another tab, or a person who may see more or less than
 * before. Nothing that it was told stays, and no answer to a question from before comes in any more.
 */
export const letGo = (now: Now) => ({ epoch: now.epoch + 1, page: now.page && emptied(now.page), typed: undefined, cut: undefined } satisfies Partial<Now>);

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
  /**
   * What this phone wrote down about its entries goes into the book of the page. What the machine said before the last doubt is no proof any more: only
   * a newer word, or a new answer, is. And a version with two contents stays one that nobody can tell, also after a reload.
   */
  function whole(next: Now): Now {
    const { page } = next;
    const known = (e: Mine) => (elsewhere(next, e) ? Infinity : page?.book.get(e.id)?.version ?? 0);
    const torn = next.mine.filter((e) => e.torn !== undefined && known(e) <= e.torn && !(known(e) === e.torn && page?.book.get(e.id)?.torn));
    const stale = next.mine.filter((e) => e.since !== undefined && !elsewhere(next, e) && (page?.jobs.get(e.id)?.stateVersion ?? Infinity) <= e.since);
    if (!page || !(stale.length + torn.length)) return next;
    const [jobs, book] = [new Map(page.jobs), new Map(page.book)];
    for (const { id, torn: version } of torn) { book.set(id, { version: version!, torn: true }); const job = jobs.get(id); if (job) jobs.set(id, neither({ ...job, stateVersion: version! })); }
    for (const { id, since, ended } of stale) { jobs.delete(id); if (!ended && since! > versionOf(next, id)) book.set(id, { version: since! }); }
    return { ...next, page: { ...page, jobs, book } };
  }
  let now = whole(first);
  const heard = new Set<() => void>();
  return {
    get: () => now,
    set(change: Partial<Now>) {
      now = whole({ ...now, ...change });
      for (const run of heard) run();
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
/** One job as we know it now. */
export const jobOf = ({ page, mine }: Pick<Now, 'page' | 'mine'>, id: string): JobInSnapshot | undefined =>
  (elsewhere({ page }, mine.find((m) => m.id === id)) ? undefined : page?.jobs.get(id));
/** The newest version that anybody named of this job. 0: nobody did. */
export const versionOf = ({ page }: Pick<Now, 'page'>, id: string) => page?.book.get(id)?.version ?? 0;

/** The page says "could not tell" only because nobody could read the newest word. The shop can say it again. */
export function unread({ page, mine }: Pick<Now, 'page' | 'mine'>, id: string): boolean {
  const proof = page?.book.get(id);
  return jobOf({ page, mine }, id)?.state === 'unsure' && !proof?.torn && proof?.state !== 'unsure';
}

type Known = Pick<Now, 'mine' | 'phone' | 'page' | 'form' | 'stored'>;
/** All that this phone knows itself about a job: the entry behind its number, the form it was written in, and if it was proven before. */
export const told = ({ mine, phone, form, stored, page }: Known): Phone & { behind: Behind } => ({
  ...phone, form, stored,
  behind: (id) => mine.find((m) => m.id === id && !elsewhere({ page }, m)),
});
/** The one rule about a receipt, for the phone, the desk and the room. */
export const provenBy = (now: Known, job: JobInSnapshot): ReceiptView | 'unsure' | undefined => (now.page ? proofOf(job, { page: now.page, ...told(now) }) : undefined);
/** The receipt that stands behind Saved, or none. */
export function savedBy(now: Known, job: JobInSnapshot | undefined): ReceiptView | undefined {
  const proof = job?.state === 'saved' ? provenBy(now, job) : undefined;
  return proof === 'unsure' ? undefined : proof;
}

type Phases = Page['boxes'] extends ReadonlyMap<string, infer P> ? P : never;
const NOTHING: Phases = new Map();

/** What happened to each box of one job. The live line forgets it at every new start, so a saved job reads it from its receipt. */
export function phasesOf(now: Now, id: string): Phases {
  const live = now.page?.boxes.get(id) ?? NOTHING;
  const job = jobOf(now, id);
  // Nobody could tell what is in the file, so no box has a tick.
  if (job?.state === 'unsure' || (job?.state === 'saved' && provenBy(now, job) === 'unsure')) return new Map([...live].filter(([, phase]) => phase !== 'matched'));
  const receipt = savedBy(now, job);
  if (!receipt) return live;
  const all = new Map(live);
  for (const { key, asked, found } of receipt.fields) if (asked !== undefined && found === asked && live.get(key) !== 'changed') all.set(key, 'matched');
  return all;
}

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
