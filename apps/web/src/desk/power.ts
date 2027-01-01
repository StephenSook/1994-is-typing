// The moment of a power cut, and what the page knew before and after it. Every word comes from the machine or the database.
import type { CutRequest, Form, JobInSnapshot } from '@1994/contract';
import { jobOf, maySee, savedBy, settled, type Now } from '../app/now';
import { copiesOf } from '../look/desktop/copies';
import { boxesFor } from './history/rights';
import { machineOf } from './machine';
import { boxText, typedSoFar } from './oldText';
import type { FileBytes } from './types';

export type When = CutRequest['when'];
export const MOMENTS: readonly When[] = ['now', 'typing', 'after_save_key', 'before_copy'];

/** The entry that a chosen moment is about: the one in the machine if the moment is still ahead of it, else the next in line. None: the next one that comes. */
export function entryFor(when: When, { page }: Pick<Now, 'page'>): string | undefined {
  const all = [...(page?.jobs.values() ?? [])].filter((j) => j.kind === 'add' || j.kind === 'edit');
  if (when === 'now') return undefined;
  const busy = all.find((j) => j.state === 'typing' || (j.state === 'checking' && when === 'before_copy'));
  return (busy ?? all.filter((j) => j.state === 'waiting').sort((a, b) => (a.queuePosition ?? 0) - (b.queuePosition ?? 0))[0])?.id;
}

export interface SeenBox { key: string; text: string; whole: boolean }
export interface Seen {
  job?: Pick<JobInSnapshot, 'id' | 'state' | 'stateVersion'>;
  boxes: readonly SeenBox[];
  bytes?: FileBytes;
  table?: string;
  /** The person lost the right to see it, so nothing of it is kept. */
  hidden?: true;
  /** The bytes that stood on the page when this entry was first looked at. They belong to the entry before it. */
  others?: FileBytes;
}
export interface Book { rev: number; rows?: number }

/**
 * again = thrown away and typed once more. kept = the next machine was seen to go on with the finished copy. already = in the book before the power
 * stopped. later = it is in the book, and this page did not see how. nothing = no entry was in the machine. Else the state it ended in.
 */
export type End = 'again' | 'kept' | 'already' | 'later' | 'nothing' | 'unsure' | Exclude<JobInSnapshot['state'], 'saved' | 'waiting' | 'typing' | 'checking'>;
export interface Story {
  /** asked = the power is still on. dark = it stopped. back = the computer runs again. */
  at: 'asked' | 'dark' | 'back';
  seen: Seen;
  book?: Book;
  /** The entry was typed after the cut. So what stood on the screen before is gone. */
  thrown: boolean;
  /** The next machine was seen to take the entry over while it was being checked. */
  taken?: true;
  /** The machine that lost its power. */
  fence?: number;
  end?: End;
  /** The book after the end. */
  after?: Book;
  /** The shop that it happened in. */
  shopId?: string;
  /** It is not true any more, or it is about another shop. Nothing of it is shown, and only a new cut begins another. */
  over?: true;
  /** The last picture that went in here. */
  from: Pick<Now, 'page' | 'cut' | 'answers' | 'sees'>;
}

export function bookOf(now: Now): Book | undefined {
  if (!now.page || now.page.needSnapshot) return undefined;
  const rev = now.page.headRev;
  return { rev, rows: copiesOf(now).find((c) => c.rev === rev)?.rowsAfter };
}

/** What stands on the old screen now, added to what was seen of the same entry before. */
export function look(before: Seen, now: Now, form: Form): Seen {
  const { page } = now;
  if (!page || page.needSnapshot) return before;
  const job = [...page.jobs.values()].find((j) => j.state === 'typing' || j.state === 'checking');
  const { screen } = page;
  // An answer without a picture is all that a role with hidden boxes gets. It has neither letters nor bytes.
  if (!job) return { boxes: [] };
  const same = before.job?.id === job.id;
  // What was hidden once stays hidden for this entry: a part of it would look like the whole.
  if (!maySee(now) || (same && before.hidden)) return { job: { id: job.id, state: job.state, stateVersion: job.stateVersion }, boxes: [], hidden: true };
  const had = same ? before.boxes : [];
  const others = same ? before.others : page.bytes;
  const here = { job: { id: job.id, state: job.state, stateVersion: job.stateVersion }, others, bytes: page.bytes === others ? undefined : page.bytes, table: screen?.table };
  // After the save key the old program shows other screens, and the same cells hold other words.
  if (!screen || job.state !== 'typing') return { ...here, boxes: had };
  const phases = page.boxes.get(job.id);
  const boxes = boxesFor(form).flatMap((f): SeenBox[] => {
    const old = had.find((b) => b.key === f.key);
    const phase = phases?.get(f.key);
    if (!phase || old?.whole) return old ? [old] : [];
    return [phase === 'started' ? { key: f.key, text: typedSoFar(screen, f.box.at), whole: false } : { key: f.key, text: boxText(screen, f.box.at).trim(), whole: true }];
  });
  return { ...here, boxes };
}

/** Is this entry in the shop's file now? Its receipt says that it was, in its own copy. Every copy after that one has to be known too. */
export function inFile(now: Now, jobId: string): boolean {
  const receipt = savedBy(now, jobOf(now, jobId));
  if (!receipt || !now.page) return false;
  const { rows, gone, headRev } = now.page;
  const name = rows?.get(receipt.rev);
  for (const [key, rev] of gone ?? []) if (rev > receipt.rev && (!name || name === key)) return false;
  const copies = new Map(copiesOf(now).map((c) => [c.rev, c.kind]));
  for (let rev = receipt.rev + 1; rev <= headRev; rev++) {
    const kind = copies.get(rev);
    // What was typed by hand or brought in can take any record away. Only the live line tells which one it was.
    if (!rows?.has(rev) && (!kind || kind === 'desk' || kind === 'import')) return false;
  }
  return true;
}
/** Sentences about now. While the page waits for a new picture of the shop nobody knows that. */
export const isNow = (end: End) => end === 'again' || end === 'later';

const IN_FILE: ReadonlySet<End> = new Set(['again', 'kept', 'already', 'later']);
/** A finished story is about its own moment. When its entry goes another way later, the old sentence must not stay. */
function later(story: Story, now: Now): Story {
  const { seen: { job }, end } = story;
  if (!job || !end || !now.page || now.page.needSnapshot) return story;
  const state = jobOf(now, job.id)?.state;
  if (IN_FILE.has(end) ? inFile(now, job.id) : state === end) return story;
  if (state === 'undone' && IN_FILE.has(end)) return { ...story, end: state, after: bookOf(now) };
  return { ...story, at: 'back', over: true };
}

/** One step on, with everything that the page knows now. The same object comes back when nothing changed. */
export function follow(was: Story | undefined, now: Now, form: Form): Story | undefined {
  const from = { page: now.page, cut: now.cut, answers: now.answers, sees: now.sees };
  if (!now.cut) return undefined;
  const shopId = now.shopId ?? now.page?.shopId;
  const begins = now.cut === 'asked' && was?.from.cut !== 'asked';
  // Who did not see the time before the cut has nothing to tell.
  if (!was && !begins) return undefined;
  if (was && !begins && was.from.page === from.page && was.from.cut === from.cut && was.from.answers === from.answers && was.from.sees === from.sees) return was;
  const story: Story = begins ? { at: 'asked', seen: { boxes: [] }, thrown: false, shopId, from } : { ...was!, from };
  if (!maySee(now)) story.seen = { ...(story.seen.job && { job: story.seen.job }), boxes: [], hidden: true };
  if (story.over) return story;
  if (story.shopId !== shopId) return { ...story, at: 'back', over: true };
  if (story.end) return later(story, now);
  if (story.at === 'asked') {
    const off = machineOf(now) === 'off' || ['stopped', 'starting', 'ready'].includes(now.cut);
    if (!off) return { ...story, seen: look(story.seen, now, form), book: bookOf(now) ?? story.book, fence: now.page?.fence ?? story.fence };
    story.at = 'dark';
  }
  if (now.cut === 'ready' && machineOf(now) === 'on' && now.page && !now.page.needSnapshot) story.at = 'back';
  const { job } = story.seen;
  const done = (end: End): Story => later({ ...story, end, after: bookOf(now) }, now);
  if (!job) return story.at === 'back' ? done('nothing') : story;
  const is = jobOf(now, job.id);
  if (!is || is.stateVersion <= job.stateVersion) return story;
  // Back in the line says nothing yet: the next computer looks first whether the finished copy is good.
  if (is.state === 'typing') return { ...story, thrown: true };
  // The database hands an entry to the next machine as "checking" only when the finished copy is good. A new machine and one step
  // from checking to checking are both needed: from typing to checking is the usual way.
  if (is.state === 'checking' && job.state === 'checking' && is.stateVersion === job.stateVersion + 1 && now.page && story.fence !== undefined && now.page.fence > story.fence) return { ...story, taken: true };
  if (!settled(is) || now.page?.needSnapshot) return story;
  if (is.state === 'saved') {
    if (!savedBy(now, is)) return story;
    if (story.thrown) return done('again');
    // One step from there to saved. With more it could have been typed again in between.
    if (story.taken) return done(is.stateVersion === job.stateVersion + 2 ? 'kept' : 'later');
    // The word about the power can be late, so it says nothing about the time of the save. The same machine without one step more says it.
    const own = now.page?.fence === story.fence && is.stateVersion === job.stateVersion + (job.state === 'checking' ? 1 : 2);
    return done(now.cut === 'stopped' && own ? 'already' : 'later');
  }
  return done(is.state as End);
}
