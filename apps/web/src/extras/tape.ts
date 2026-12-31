// One replay: the pictures that this page received while one entry was typed. film.ts makes it, and nothing here changes it.
import type { OldPicture } from '../desk/types';

/** One moment: the whole old screen, and the box that was being typed. */
export interface Shot { at: number; screen: OldPicture; box?: string; state: 'typing' | 'checking' }
export interface Tape {
  jobId: string;
  /** The version of the entry when this try began. A new try has a higher one. */
  version: number;
  began: number;
  shots: Shot[];
  /** False when this page came late, or missed something on the way. Then the replay says so. */
  whole: boolean;
  /** The old program was done with it. Nothing is shown as a replay before that. */
  over: boolean;
}

/** The moment to show after so many milliseconds. */
export function shotAt({ began, shots }: Tape, ms: number): Shot {
  let [from, to] = [0, shots.length - 1];
  while (from < to) {
    const middle = Math.ceil((from + to) / 2);
    if (shots[middle]!.at - began <= ms) from = middle; else to = middle - 1;
  }
  return shots[from]!;
}
export const lengthOf = ({ began, shots }: Tape) => shots.at(-1)!.at - began;
/** From the first letter to the last, without the check that comes after. */
export const typingTime = ({ began, shots }: Tape) => (shots.find((s) => s.state === 'checking') ?? shots.at(-1)!).at - began;

/** For people who want no motion: the end of each box, and the end of the whole. */
export const stopsOf = ({ began, shots }: Tape): number[] =>
  shots.flatMap((s, i) => { const next = shots[i + 1]; return !next || (s.box && next.box !== s.box) ? [s.at - began] : []; });
