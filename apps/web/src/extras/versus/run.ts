// What is measured of one card, and the file of it. Nobody's name is in there, and nothing that was not measured.
import type { Way } from './cards';

export interface Measured {
  /** From the first key or tap to the end of the person's part: the old program is at its menu again, or Save was tapped. */
  seconds: number;
  /** From the same moment until the entry was in the file, as far as that side can know. By hand it is the same moment. */
  until: number;
  /** Everything that was pressed: letters, Enter, and keys that take something back. */
  keys: number;
  /** Fingers and mouse, on the form or on the keys that the page draws. */
  taps: number;
  /** Keys that were not the next one on the card. */
  wrong: number;
  /** The person stopped before the end. */
  stopped: boolean;
  /** Something came in that nobody typed: pasted words, or a word that the keyboard or the browser put in. */
  helped: boolean;
  /** The page was not in front for a while, and the clock went on. */
  away: boolean;
}
export interface Judged {
  /** The shared checker says that the file holds this card, once, and nothing else changed that may not. */
  right: boolean;
  /** Its own words, for the file. */
  check: string;
  /** The hash of the whole book afterwards. */
  book?: string;
  /** Is there a new customer at all? */
  there: boolean;
  /** Boxes in which the file says something else than the card. */
  differs: { key: string; asked: string; found: string }[];
}
export type Side = Measured & Judged;
export interface Run { id: string; day: string; card: number; first: Way; touch: boolean; hand?: Side; form?: Side }

export const WHAT = '1994 by hand';
export const fileOf = (runs: readonly Run[]) => new TextEncoder().encode(`${JSON.stringify({ what: WHAT, version: 1, runs }, undefined, 1)}\n`);
export const nameOf = (runs: readonly Run[]) => `by-hand-${runs[0]?.id.slice(0, 8) ?? 'empty'}.json`;
