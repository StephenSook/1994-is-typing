// What stays of a proof when its receipt has to go: that this entry was saved, or taken back, and when. No value of the book is in it.
import { OVER } from '../phone/page';
import type { Mine } from '../session';
import { elsewhere, jobOf, practising, provenBy, savedBy, settled, type Now } from './now';

/**
 * The mark of an entry that this phone sent. It begins while the proof holds, and only then. It ends when a newer word of the same shop says something
 * else. A receipt with boxes that this person may not see is no such word, and neither is silence. A word from the way to the book is older than the proof.
 */
export function markOf(now: Now, { id, taken, proven }: Mine, at: number): number | undefined {
  const job = jobOf(now, id);
  // A late answer shows nothing, but a word against the proof is in the book, and it ends the mark.
  const word = practising(now) ? undefined : now.page?.book.get(id)?.state;
  if (word && word !== 'saved' && OVER.has(word)) return undefined;
  if (!job || practising(now)) return proven;
  if (savedBy(now, job)) return taken ? proven ?? at : proven;
  const silent = !settled(job) || (job.state === 'saved' && (provenBy(now, job) !== 'unsure' || !!job.receipt?.hidden.length || job.receipt?.restricted));
  return silent ? proven : undefined;
}

/** Saved was taken away, and only the next word with a receipt gives it back: not the time, not a lost line and not a reload. */
export function doubtOf(now: Now, { id, doubt }: Mine): true | undefined {
  const job = jobOf(now, id);
  return job?.state !== 'saved' ? doubt : job.receipt ? undefined : true;
}

/** The version of it that has two contents, as long as nobody names a higher one. It outlives a reload, because the next picture shows only one of the two. */
export function tornAt(now: Now, { id, shopId, torn }: Mine): number | undefined {
  const known = elsewhere(now, { shopId }) ? undefined : now.page?.book.get(id);
  return known && known.version >= (torn ?? 0) ? (known.torn ? known.version : known.version === torn ? torn : undefined) : torn;
}
