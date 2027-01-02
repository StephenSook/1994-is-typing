// What this phone knows about one of its jobs, and how each thing that happens changes it. One place for all of it, and nothing here asks or writes.
import type { Mine } from '../session';

export type Happened =
  /** It leaves the phone now, or may leave it. What the person saw on the old screen was before that. */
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
export const NEW: Partial<Mine> = { taken: undefined, tried: undefined, gone: undefined, had: undefined, heard: undefined, refused: undefined, noted: undefined, sample: undefined };

/** The shop had it once, as far as this phone was told. */
const hadIt = (e: Mine, known = 0) => known > 0 || !!e.taken || !!e.gone || !!e.had;

/**
 * An entry that the shop had can have been typed in, whatever is said later. So a missing answer makes it "could not tell", and only a word that names it
 * again ends the doubt. Its versions are over then, because the next job under this number begins at its first one.
 */
export function after(e: Mine, what: Happened): Partial<Mine> {
  switch (what.it) {
    case 'goes': return { tried: true, noted: undefined };
    case 'answer': return { taken: true, refused: undefined, gone: undefined, had: undefined };
    case 'no': case 'missing': return { taken: undefined, heard: undefined, ...(hadIt(e, what.known) ? { gone: true, tried: true, refused: undefined } : { tried: undefined, refused: true }) };
    case 'retry': return { taken: undefined, tried: true, refused: undefined, gone: undefined, had: hadIt(e, what.known) || undefined, heard: undefined };
  }
}
