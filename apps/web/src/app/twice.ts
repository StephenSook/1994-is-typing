// The same words must not go into the book a second time before the person has read that there may be two.
import { UNKNOWN, type Mine, type Session } from '../session';
import type { Origin } from './again';
import { jobOf, type Now } from './now';

/** The old program or the shop said no, or it was taken back. Nothing of it is in the book. */
const NOT_IN = new Set(['refused', 'conflict', 'undone', 'dropped']);

const family = (mine: readonly Mine[], { kin }: Origin) => mine.filter((e) => (e.kin ?? e.id) === kin);

/**
 * Does one say exactly what the other says? Words from an entry can be changed in the form until they are another customer, and nobody can tell that from a
 * correction. So only with the same words, as the same kind of wish, one entry takes the place of another.
 */
const wordsOf = ({ kind, row, values, orders }: Mine) => JSON.stringify([kind, row?.key, orders, Object.entries(values).sort()]);
export const sameWords = (a: Mine, b: Mine) => wordsOf(a) === wordsOf(b);
/** A later entry has its words, all of them. The list begins with the newest. */
export const sentAgain = (mine: readonly Mine[], entry: Mine) => (family(mine, { kin: entry.kin ?? entry.id }).find((m) => sameWords(m, entry))?.id ?? entry.id) !== entry.id;

/** Is this somebody else than the entry whose words stood in the form before it was emptied? Only when that one is still here and has another name. */
export const isOther = (mine: readonly Mine[], origin: Origin, { send }: Mine, name: string) => {
  const names = family(mine, origin).map((e) => e.send[name]);
  return names.length > 0 && names.every((n) => n !== undefined && n !== send[name]);
};

/** The numbers under which these words may be in the book, or may still get there. One that fell out of the list counts: nobody can say what became of it. */
export function mayBeIn(now: Now, session: Session, origin: Origin): string[] {
  const mine = session.mine();
  const all = family(mine, origin);
  const out = (e: Mine) => {
    const job = jobOf(now, e.id);
    return job ? NOT_IN.has(job.state) : !e.gone && (e.refused || (now.failed.get(e.id) ?? UNKNOWN) !== UNKNOWN || (!e.tried && !e.taken && !!e.shopId && e.shopId !== now.shopId));
  };
  const missing = [...origin.heirs ?? [], ...all.flatMap((e) => e.heirs ?? [])].filter((id) => !mine.some((e) => e.id === id));
  return [...new Set([...all.filter((e) => !out(e)).map((e) => e.id), ...missing])];
}

/** Every entry with these words knows of the new number before that goes out. False: this browser has no room. */
export const tellAll = (session: Session, { kin }: Origin, heirs: string[]): boolean =>
  family(session.mine(), { kin }).every((e) => session.mark(e.id, { kin, heirs }));
