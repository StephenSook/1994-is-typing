// The list for closing time: the entries of this phone in the shop that is here now, from today, and everything older that is not over.
import type { Field } from '@1994/contract';
import { jobOf, settled, type Now } from '../app/now';
import type { Mine } from '../session';

/** open = we know that it waits or is being typed. unknown = nobody told this page yet what became of it. */
export interface Row { entry: Mine; is: 'open' | 'unknown' | 'over' }
export interface Closing { rows: Row[]; /** When the oldest open one was written. */ oldest?: number; open: number; /** The ones without an answer. */ unknown: string[]; /** Some of today have left the phone's list. */ short: boolean }

/** The time zone of this phone. The shop has one of its own in the database, but no answer carries it to the page yet. */
export const phoneZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;
export const sameDay = (a: number, b: number, timeZone: string) => {
  const day = new Intl.DateTimeFormat('en', { timeZone, dateStyle: 'short' });
  return day.format(a) === day.format(b);
};

/** `said` = what the phone says of an entry, as the key of its state. */
export function closingList(now: Pick<Now, 'mine' | 'page' | 'answers' | 'shopId' | 'gone'>, at: number, zone: string, said: (id: string) => string): Closing {
  const { shopId } = now;
  const is = (e: Mine): Row['is'] => {
    const job = jobOf(now, e.id);
    if (job) return settled(job) ? 'over' : 'open';
    // It is out of the line, and no shop has it.
    if (said(e.id) === 'dropped') return 'over';
    // It left this phone, and no answer is here. That can mean anything.
    return e.tried || e.taken ? 'unknown' : 'open';
  };
  const rows = now.mine
    // One without a shop was written before there was one, and goes to the one that is here now.
    .filter((e) => !e.sample && (e.kind === 'add' || e.kind === 'edit') && (!e.shopId || e.shopId === shopId))
    .map((entry): Row => ({ entry, is: is(entry) }))
    .filter(({ entry, is }) => is !== 'over' || (entry.at !== undefined && sameDay(entry.at, at, zone)));
  const all = (kind: Row['is']) => rows.filter((r) => r.is === kind);
  const open = all('open').sort((a, b) => (a.entry.at ?? 0) - (b.entry.at ?? 0));
  const gone = now.gone?.();
  return {
    rows: [...open, ...all('unknown'), ...all('over')], open: open.length, unknown: all('unknown').map((r) => r.entry.id),
    // One without a time is older than this list. Then nobody can say how long the oldest waits.
    oldest: open[0]?.entry.at,
    short: gone !== undefined && sameDay(gone, at, zone),
  };
}

/** Who the entry is about, in the first box that a person sees. Never the number of the customer: nobody on a phone sees that. */
export const nameIn = ({ values, was }: Mine, fields: readonly Field[]): string | undefined => {
  const { key } = fields[0]!;
  return values[key] || was?.[key] || undefined;
};
