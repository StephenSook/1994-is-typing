// The one book about what was said of the entries of one shop. A picture, a message and an answer of the database are weighed by the same rule, so the
// order in which they come changes nothing: docs/plan/CONTRACT.md, "Only an answer to read_job proves".
import type { JobInSnapshot } from '@1994/contract';

/** What was heard of one entry. */
export interface Proof {
  /** The highest one that anybody named. */
  version: number;
  /** Two contents were said under this version, so nobody can tell. Only a higher version ends that. */
  torn?: true;
  /** What was said under it, when somebody could read it. */
  state?: JobInSnapshot['state'];
  /** Its reason, and the receipt that proved it. They go with the right to see them, so they are only compared with what was heard under the same one. */
  reason?: string;
  rest?: string;
}
export type Proofs = ReadonlyMap<string, Proof>;
/** What could be read of a word that nobody could read whole. `any`: it can be an undo or a restore, because its kind could not be read. */
export interface Damaged { state?: JobInSnapshot['state']; any?: true }

/**
 * What stands behind Saved and Undone. An answer in time proved it, and `at` is when its question went out. `plain`: on a line that is open, so it is
 * said without that time. 'gone': there was a proof, and something took it away. 'unfit': the answer came with a receipt that proves nothing.
 */
export type On = { readonly at: number; readonly plain?: true } | 'gone' | 'unfit';

/** What this person may see is another thing now, or the page lets go of the shop. The versions, the states and the torn marks stay. */
export const raise = (book: Proofs): Proofs => new Map([...book].map(([id, { rest: _, reason: __, ...proof }]) => [id, proof]));

/** What is left of an entry when nobody can tell. */
export const neither = ({ id, kind, stateVersion }: JobInSnapshot): JobInSnapshot => ({ id, kind, state: 'unsure', stateVersion });
