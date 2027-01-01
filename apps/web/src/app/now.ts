// Everything the page knows about the old computer, in one place. line.ts writes it, the page only reads it.
import type { CutStatus, Form, JobInSnapshot, Key, ReceiptView, RecordRow, UndoPreview } from '@1994/contract';
import type { Ask, Question } from '../desk/history/asked';
import { proofOf } from '../phone/match';
import type { Phone } from '../phone/says';
import type { Page } from '../phone/page';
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
  /** The highest version that the database named of each entry. It outlives the answer. */
  heard?: ReadonlyMap<string, number>;
  phone: Phone;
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
  /** What this tab asked of the shop: put back, undo and cut, the oldest first. */
  asks?: readonly Ask[];
  /** One more each time the page lets go of a shop. */
  visit?: number;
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
  /** These three go out only while the question still stands. */
  cut(q: Question): Promise<void>;
  takeKeyboard(): Promise<void>;
  giveKeyboard(): void;
  press(key: Key): void;
  find(formId: string, query: string): Promise<RecordRow[]>;
  /** What an undo would do. A machine makes that first, so this can take up to two minutes. The signal ends the waiting. */
  previewUndo(jobId: string, signal?: AbortSignal, shopId?: string): Promise<UndoPreview>;
  undo(preview: UndoPreview, q?: Question): Promise<void>;
  restore(q: Question): Promise<void>;
  /** Asks once more what became of something that this tab asked. */
  lookAgain(id: string): Promise<void>;
  keepMine(entry: Mine): Promise<string>;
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
  link: connected ? 'resting' : 'off', shop: false, page: null, answers: new Map(), failed: new Map(), phone: { mode: 'cloud' }, waiting, mine, sees: true,
});

/** Nobody has to remember to let go: the store sees by itself that it is another shop, in or out of practice, or another right to see. */
function emptied(now: Now, next: Now): Partial<Now> {
  const shopOf = ({ shopId, page }: Now) => shopId ?? page?.shopId;
  const moved = (!!shopOf(now) && shopOf(now) !== shopOf(next)) || practising(now) !== practising(next);
  if (!moved && maySee(now) === maySee(next)) return {};
  return { ...letGo(now), ...(moved && { failed: new Map() }) };
}

/**
 * The one source of truth. A very small store, so that the first page needs no library for it.
 * The database can know more of an entry than the live line said. The newer of the two is put in here, once, so the phone, the
 * windows, the room and the sounds can never read two different states of one entry.
 */
export function openNow(first: Now) {
  function whole(next: Now): Now {
    // What the machine or an answer said before the last doubt about an entry is no proof any more. Only a newer word, or a new answer, is.
    const stale = next.mine.filter((e) => e.since !== undefined && (jobOf(next, e.id)?.stateVersion ?? Infinity) <= e.since);
    if (stale.length) {
      const answers = new Map(next.answers);
      const page = next.page && { ...next.page, jobs: new Map(next.page.jobs), omitted: new Map(next.page.omitted) };
      for (const { id, since } of stale) { answers.delete(id); page?.jobs.delete(id); page?.omitted.set(id, Math.max(since!, page.omitted.get(id) ?? 0)); }
      next = { ...next, answers, page };
    }
    if (!next.page) return next;
    const page = withAnswers(next.page, next.answers);
    // Who may not see the screen keeps no picture of it, no letters and no bytes, anywhere on the page.
    return maySee(next) ? { ...next, page } : { ...next, typed: undefined, page: { ...page, screen: undefined, bytes: undefined } };
  }
  let now = whole(first);
  const heard = new Set<() => void>();
  return {
    get: () => now,
    set(change: Partial<Now>) {
      now = whole({ ...now, ...emptied(now, { ...now, ...change }), ...change });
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
/** One job as we know it now, from the one of the two that is newer. Without a picture of the shop there is only the answer. */
export function jobOf({ page, answers }: Pick<Now, 'page' | 'answers'>, id: string): JobInSnapshot | undefined {
  const answer = answers.get(id);
  return answer && (!page || newer(page, answer)) ? answer : page?.jobs.get(id);
}
/** The newest version that anybody named of this job. 0: nobody did. */
export const versionOf = ({ page, answers, heard }: Pick<Now, 'page' | 'answers' | 'heard'>, id: string) =>
  Math.max(0, ...[page?.jobs.get(id)?.stateVersion, page?.omitted.get(id), answers.get(id)?.stateVersion, heard?.get(id)].filter((n) => n !== undefined));
/**
 * The one place where a page lets go of a shop: another shop, the end of it, the practice copy, or a person who may see more or less than before.
 * Nothing that it was told stays. Only the versions do, so that an older picture is not believed later. What is shown next comes out of the next picture.
 */
export const letGo = (now: Now) => ({
  page: null, answers: new Map(), typed: undefined, asks: [], cut: undefined, visit: (now.visit ?? 0) + 1,
  heard: new Map([...now.heard ?? [], ...now.page?.omitted ?? [], ...now.page?.jobs ?? [], ...now.answers].map(([id]) => [id, versionOf(now, id)])),
} satisfies Partial<Now>);
export const settled = (job: JobInSnapshot | undefined) => !!job && SETTLED.has(job.state);

/** The page with the database's own answers put in, where they are newer. */
export function withAnswers(page: Page, answers: Now['answers']): Page {
  const more = [...answers].filter(([, answer]) => newer(page, answer));
  return more.length ? { ...page, jobs: new Map([...page.jobs, ...more]) } : page;
}

type Known = Pick<Now, 'mine' | 'phone' | 'page' | 'form'>;
/** The words of this phone behind a number, and the form of the boxes they went into. */
export const wordsBehind = ({ mine, form }: Pick<Now, 'mine' | 'form'>, id: string) => {
  const entry = mine.find((m) => m.id === id);
  return { sent: entry?.kind, send: entry?.send, boxes: form?.fields, gone: entry?.gone };
};
/** The one rule about a receipt, for the phone, the desk and the room. */
export const provenBy = (now: Known, job: JobInSnapshot): ReceiptView | 'unsure' | undefined =>
  now.page ? proofOf(job, { page: now.page, mode: now.phone.mode, ...wordsBehind(now, job.id) }) : undefined;
/** The receipt that stands behind Saved, or none. */
export function savedBy(now: Known, job: JobInSnapshot | undefined): ReceiptView | undefined {
  const proof = job?.state === 'saved' ? provenBy(now, job) : undefined;
  return proof === 'unsure' ? undefined : proof;
}

/** This page may see the old screen. The copy in the browser belongs to whoever opened it. */
export const maySee = (now: Pick<Now, 'sees' | 'phone'>) => now.sees || practising(now);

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
