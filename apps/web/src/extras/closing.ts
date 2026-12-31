// The list for closing time: the entries of this phone from today, and everything older that is still open.
import { jobOf, settled, type Now } from '../app/now';
import type { Mine } from '../session';

/** session.ts keeps no more finished entries than this. A test holds the two together. */
export const KEPT = 12;

export interface Row { entry: Mine; open: boolean }
export interface Closing { rows: Row[]; /** When the oldest open one was written. */ oldest?: number; open: number; /** Earlier ones of today may have left the phone's own list. */ short: boolean }

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

export function closingList(now: Pick<Now, 'mine' | 'page' | 'answers'>, at: number, outOfLine: (id: string) => boolean): Closing {
  const rows = now.mine
    .filter((e) => !e.sample && (e.kind === 'add' || e.kind === 'edit'))
    .map((entry): Row => ({ entry, open: !settled(jobOf(now, entry.id)) && !outOfLine(entry.id) }))
    .filter(({ entry, open }) => open || (entry.at !== undefined && sameDay(entry.at, at)));
  const waits = rows.filter((r) => r.open).sort((a, b) => (a.entry.at ?? 0) - (b.entry.at ?? 0));
  const last = now.mine.at(-1);
  return {
    rows: [...waits, ...rows.filter((r) => !r.open)], open: waits.length,
    // One without a time is older than this list. Then nobody can say how long the oldest waits.
    oldest: waits[0]?.entry.at,
    short: now.mine.length >= KEPT && (last?.at === undefined || sameDay(last.at, at)),
  };
}
