// What this phone knows about one of its jobs, and how each thing that happens changes it. One place for all of it, and nothing here asks or writes.
import type { Mine } from '../session';

export type Happened =
  /** It leaves the phone now, or may leave it. */
  | { it: 'goes' }
  /** The shop named this number, in an answer to a question that was asked after the last doubt. */
  | { it: 'answer' }
  /** The shop says that it has no such number. `known` = the newest version of it that anybody named to this page. */
  | { it: 'missing'; known: number }
  /** The shop said a clear no. */
  | { it: 'no'; known: number }
  /** Somebody asks what became of it, and it may go out once more under the same number. */
  | { it: 'retry'; known: number };

/** Nobody knows anything of a new number, also when its words were sent before under another one. */
export const NEW: Partial<Mine> = { taken: undefined, tried: undefined, gone: undefined, since: undefined, ended: undefined, torn: undefined, proven: undefined, asked: undefined, refused: undefined, noted: undefined, sample: undefined };

/** The shop had it once, as far as this phone was told. */
const hadIt = (e: Mine, known = 0) => known > 0 || !!e.taken || !!e.gone || e.since !== undefined;

/**
 * An entry that the shop had can have been typed in, whatever is said later. So a missing answer makes it "could not tell", and only an answer that
 * names it ends the doubt. `since` stays until then: a receipt up to that version was seen before the doubt, and is no answer to it.
 */
export function after(e: Mine, what: Happened): Partial<Mine> {
  const doubt = (known: number): Partial<Mine> => ({ gone: true, tried: true, proven: undefined, refused: undefined, since: Math.max(e.since ?? 0, known) });
  switch (what.it) {
    case 'goes': return { tried: true };
    case 'answer': return { taken: true, refused: undefined, gone: undefined, since: undefined, ended: undefined };
    case 'no': return hadIt(e, what.known) ? doubt(what.known) : { taken: undefined, tried: undefined, refused: true };
    case 'missing': return { asked: (e.asked ?? 0) + 1, ...(hadIt(e, what.known) ? doubt(what.known) : { taken: undefined, tried: undefined, refused: true }) };
    case 'retry': return { asked: (e.asked ?? 0) + 1, taken: undefined, proven: undefined, tried: true, refused: undefined, gone: undefined, ...(hadIt(e) && { since: Math.max(e.since ?? 0, what.known) }) };
  }
}
