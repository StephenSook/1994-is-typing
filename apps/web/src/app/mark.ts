// What stays of a proof when its receipt has to go: that this entry was saved, and when. No value of the book is in it.
import type { Mine } from '../session';
import { jobOf, practising, provenBy, savedBy, settled, type Now } from './now';

/**
 * The mark of an entry that this phone sent. It begins while the proof holds, and only then. It ends when a newer word of the same shop says something
 * else. A receipt with boxes that this person may not see is no such word, and neither is silence. A word from the way to the book is older than the proof.
 */
export function markOf(now: Now, { id, kind, taken, proven }: Mine, at: number): number | undefined {
  const job = jobOf(now, id);
  if (!job || practising(now)) return proven;
  if (savedBy(now, job)) return taken && (kind === 'add' || kind === 'edit') ? proven ?? at : proven;
  const silent = !settled(job) || (job.state === 'saved' && (provenBy(now, job) !== 'unsure' || job.receipt?.hidden));
  return silent ? proven : undefined;
}
