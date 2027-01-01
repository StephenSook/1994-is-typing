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
