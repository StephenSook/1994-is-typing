// What is measured of one card, and the file of it. Nobody's name is in there, and nothing that was not measured.
import type { Way } from './cards';

export type { Way };

export interface Measured {
  /** From the moment when the start screen is in front of the person to the key or tap that saves. */
  seconds: number;
  /** From the same moment until the entry was in the file, as far as that side can know: the old program is at its menu again, or our line says saved.
   *  Only when a new record is in the file, and nobody stopped. */
  until?: number;
  /** Every letter that came in, and every other key that was pressed. */
  keys: number;
  /** Fingers and mouse, on the form or on the keys that the page draws. */
  taps: number;
  /** How often the person asked for the next step. */
  help: number;
  /** The person stopped before the end. */
  stopped: boolean;
  /** Something came in that nobody typed: pasted words, or a word that the keyboard or the browser put in. */
  helped: boolean;
  /** The page was hidden for a while, and the clock went on. */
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
/** What one side left behind. A time until the entry was in the file needs an entry in the file, whatever that side itself says. */
export function sideOf({ until, ...counted }: Measured, judged: Judged): Side {
  return { ...counted, ...(judged.there && !counted.stopped && until !== undefined && { until }), ...judged };
}
export interface Run {
  id: string; day: string; card: number; first: Way; touch: boolean;
  /** Sides that were begun and have no result: somebody closed the page in the middle. A side stands here from its start until its end is written down. */
  left: Way[];
  /** In a series: had the person used the old program before its first card? */
  knew?: boolean;
  hand?: Side; form?: Side;
}

export const WHAT = '1994 by hand';
export const VERSION = 3;
export const fileOf = (runs: readonly Run[]) => new TextEncoder().encode(`${JSON.stringify({ what: WHAT, version: VERSION, runs }, undefined, 1)}\n`);
export const nameOf = (runs: readonly Run[]) => `by-hand-${runs[0]?.id.slice(0, 8) ?? 'empty'}.json`;
