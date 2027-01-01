// Weighs one word about an entry against what was heard before. It comes with the line, because nobody says a word before that.
import type { JobInSnapshot } from '@1994/contract';
import { neither, type Damaged, type Proof } from './proofs';

/** The same content is the same text. No order means anything: neither the one of the boxes nor the one of the names in them. */
const plain = (value: unknown): unknown => (Array.isArray(value) ? value.map((v) => JSON.stringify(plain(v))).sort()
  : value !== null && typeof value === 'object' ? Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, v]) => [key, plain(v)]) : value);

/**
 * Writes down a word about an entry, and gives back what counts from now on. Nothing: the word is older than one that was heard already.
 * `damaged`: nobody could read it, and this is the state that stood there, if that one could be read. `under`: false when it was perhaps said for what this person could see before, so its receipt is compared with nothing.
 */
export function note(book: Map<string, Proof>, job: JobInSnapshot, damaged?: Damaged, under = true): JobInSnapshot | undefined {
  const { id, reason, receipt, stateVersion: version } = job;
  const state = damaged ? damaged.state : job.state;
  const old = book.get(id);
  if (old && old.version > version) return undefined;
  const same = old?.version === version ? old : undefined;
  if (same?.torn) return neither(job);
  // Nobody could read its receipt, or that one did not fit. Then only the state is compared, and what was read of this version before stays for the next one.
  const read = !damaged && !job.receiptTooLarge;
  // In a message and in a picture the server may leave the receipt out. That is no other content.
  const whole = read && (state !== 'saved' || !!receipt);
  const rest = whole && under ? JSON.stringify([reason, plain(receipt)]) : same?.rest;
  const torn = same?.state !== undefined && state !== undefined && (same.state !== state || (same.rest !== undefined && same.rest !== rest));
  const known = state ?? same?.state;
  book.set(id, torn ? { version, torn } : { version, ...(known && { state: known }), ...(rest !== undefined && { rest }) });
  return torn || !read ? neither(job) : job;
}
