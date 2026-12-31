// Everything the page knows about the old computer, in one place. line.ts writes it, the page only reads it.
import type { CutStatus, Form, JobInSnapshot, Key, ReceiptView, RecordRow, UndoPreview } from '@1994/contract';
import { agrees, isFor, type Phone } from '../phone/says';
import type { Page } from '../phone/store';
import type { Mine } from '../session';

export interface Now {
  /** off = this build has no address of an old computer. resting = nobody looked at the page yet. */
  link: 'off' | 'resting' | 'opening' | 'open' | 'lost' | 'ended' | 'busy' | 'closed' | 'old';
  /** The visitor has a shop of their own. */
  shop: boolean;
  /** That shop. It stays here when the shop has ended, until the next one opens. */
  shopId?: string;
  /** What the machine and the database said. Nothing until the shop is open. */
  page: Page | null;
  /** Answers of the database about jobs that the machine did not speak about yet. */
  answers: ReadonlyMap<string, JobInSnapshot>;
  phone: Phone;
  /** Entries that the shop refused to take at all, with its code. They were never typed. UNKNOWN: nobody could tell. */
  failed: ReadonlyMap<string, string>;
  /** Entries that are only on this phone. */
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
  previewUndo(jobId: string): Promise<UndoPreview>;
  undo(preview: UndoPreview): Promise<void>;
  restore(rev: number): Promise<void>;
  keepMine(entry: Mine): Promise<string>;
  /** Asks for the present state again. */
  look(): void;
  /** Reads one job from the database, for an entry that the machine did not list. */
  read(jobId: string): Promise<void>;
  /** Asks again what became of an entry, with the same number. */
  ask(jobId: string): Promise<void>;
  /** The shop's files as they are now, name and bytes. Only the practice copy can give them so far. */
  files?(): [name: string, bytes: Uint8Array][];
  /** Starts again after "busy", "closed" or the end of the shop. */
  again(): void;
  close(): void;
}

export const atRest = (connected: boolean, mine: readonly Mine[], waiting: number): Now => ({
  link: connected ? 'resting' : 'off', shop: false, page: null, answers: new Map(), failed: new Map(), phone: { mode: 'cloud', waiting }, waiting, mine, sees: true,
});

/** The one source of truth. A very small store, so that the first page needs no library for it. */
export function openNow(first: Now) {
  let now = first;
  const heard = new Set<() => void>();
  return {
    get: () => now,
    set(change: Partial<Now>) {
      now = { ...now, ...change };
      for (const run of heard) run();
    },
    subscribe(run: () => void) {
      heard.add(run);
      return () => void heard.delete(run);
    },
  };
}
export type NowStore = ReturnType<typeof openNow>;

const SETTLED = new Set(['saved', 'refused', 'conflict', 'unsure', 'set_aside', 'undone', 'dropped']);

/** Does this answer of the database say more than the machine did? The page keeps the version of a job also when it is no longer in the list. */
const newer = ({ jobs, omitted }: Page, { id, stateVersion }: JobInSnapshot) => stateVersion > (jobs.get(id)?.stateVersion ?? (omitted.get(id) ?? 0) - 1);
/** One job as we know it now, from the one of the two that is newer. */
export function jobOf({ page, answers }: Pick<Now, 'page' | 'answers'>, id: string): JobInSnapshot | undefined {
  const answer = answers.get(id);
  return answer && (!page || newer(page, answer)) ? answer : page?.jobs.get(id);
}
export const settled = (job: JobInSnapshot | undefined) => !!job && SETTLED.has(job.state);

/** The page with the database's own answers put in, where they are newer. */
export function withAnswers(page: Page, answers: Now['answers']): Page {
  const more = [...answers].filter(([, answer]) => newer(page, answer));
  return more.length ? { ...page, jobs: new Map([...page.jobs, ...more]) } : page;
}

/**
 * What may be said of an entry that the machine calls saved. The phone, the desk and the room all ask this one rule, so none of them says more
 * than another: 'unsure' when the receipt speaks against it, and nothing while the receipt is not there or belongs to something else.
 */
export function provenBy({ mine, phone, page }: Pick<Now, 'mine' | 'phone' | 'page'>, { id, kind, receipt }: JobInSnapshot): ReceiptView | 'unsure' | undefined {
  if (!page || receipt?.jobId !== id || receipt.kind !== kind || receipt.place !== phone.mode || receipt.rev > page.headRev) return undefined;
  const entry = mine.find((m) => m.id === id);
  return agrees(receipt) && (!entry || isFor(receipt, entry.send)) ? receipt : 'unsure';
}
/** The receipt that stands behind Saved, or none. */
export function savedBy(now: Pick<Now, 'mine' | 'phone' | 'page'>, job: JobInSnapshot | undefined): ReceiptView | undefined {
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
