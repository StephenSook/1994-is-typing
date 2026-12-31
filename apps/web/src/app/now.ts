// Everything the page knows about the old computer, in one place. line.ts writes it, the page only reads it.
import type { CutStatus, JobInSnapshot, Key, RecordRow, UndoPreview } from '@1994/contract';
import type { Phone } from '../phone/says';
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
  /** Entries that the shop refused to take at all, with its code. They were never typed. */
  failed: ReadonlyMap<string, string>;
  /** Entries that are only on this phone. */
  waiting: number;
  /** This visitor's last entries, the newest first. */
  mine: readonly Mine[];
  /** When the old computer was first asked for, while there is no picture yet. */
  askedAt?: number;
  /** False when this page may not see the old screen. */
  sees: boolean;
  /** The letters that stand in the box being typed now, read from the old screen. */
  typed?: string;
  /** What became of the last time somebody cut the power. */
  cut?: CutStatus['state'];
}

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

/** One job as we know it now. What the machine says goes before what the database once answered. */
export const jobOf = (now: Now, id: string): JobInSnapshot | undefined => now.page?.jobs.get(id) ?? now.answers.get(id);
export const settled = (job: JobInSnapshot | undefined) => !!job && SETTLED.has(job.state);

/** The page with the database's own answers put in, for a job that the machine has not spoken about. */
export function withAnswers(page: Page, answers: Now['answers']): Page {
  const missing = [...answers].filter(([id]) => !page.jobs.has(id));
  return missing.length ? { ...page, jobs: new Map([...page.jobs, ...missing]) } : page;
}

type Phases = Page['boxes'] extends ReadonlyMap<string, infer P> ? P : never;
const NOTHING: Phases = new Map();

/** What happened to each box of one job. The live line forgets it at every new start, so a saved job reads it from its receipt. */
export function phasesOf(now: Now, id: string): Phases {
  const live = now.page?.boxes.get(id) ?? NOTHING;
  const job = jobOf(now, id);
  if (job?.state !== 'saved' || !job.receipt) return live;
  const all = new Map(live);
  for (const { key, asked, found } of job.receipt.fields) if (asked !== undefined && found === asked && live.get(key) !== 'changed') all.set(key, 'matched');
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
