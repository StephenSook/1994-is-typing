// The one book about what was said of the entries of one shop. A picture, a message and an answer of the database are weighed by the same rule, so the
// order in which they come changes nothing: docs/plan/CONTRACT.md, "One version has one content".
import type { JobInSnapshot } from '@1994/contract';

/** What was heard of one entry. */
export interface Proof {
  /** The highest one that anybody named. */
  version: number;
  /** Two contents were said under this version, so nobody can tell. Only a higher version ends that. */
  torn?: true;
  /** What was said under it, when somebody could read it. */
  state?: JobInSnapshot['state'];
  /** The rest of its content, its reason and its receipt. It goes with the right to see it, so it is only compared with what was heard under the same one. */
  rest?: string;
}
export type Proofs = ReadonlyMap<string, Proof>;
/** A word that nobody could read whole. */
export interface Damaged { state?: JobInSnapshot['state'] }

/** What this person may see is another thing now, or the page lets go of the shop. The versions, the states and the torn marks stay. */
export const raise = (book: Proofs): Proofs => new Map([...book].map(([id, { rest: _, ...proof }]) => [id, proof]));

/** What is left of an entry when nobody can tell. */
export const neither = ({ id, kind, stateVersion }: JobInSnapshot): JobInSnapshot => ({ id, kind, state: 'unsure', stateVersion });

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
  const whole = !damaged && !job.receiptTooLarge;
  const rest = whole && under ? JSON.stringify([reason, plain(receipt)]) : same?.rest;
  const torn = same?.state !== undefined && state !== undefined && (same.state !== state || (same.rest !== undefined && same.rest !== rest));
  const known = state ?? same?.state;
  book.set(id, torn ? { version, torn } : { version, ...(known && { state: known }), ...(rest !== undefined && { rest }) });
  return torn || !whole ? neither(job) : job;
}
