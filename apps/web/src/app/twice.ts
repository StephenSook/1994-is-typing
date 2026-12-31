// The same words must not go into the book a second time before the person has read that there may be two.
import { UNKNOWN, type Mine, type Session } from '../session';
import { jobOf, type Now } from './now';

/** Where words come from that a person takes up again. */
export type Origin = Pick<Mine, 'kin' | 'heirs'>;
/** The old program or the shop said no, or it was taken back. Nothing of it is in the book. */
const NOT_IN = new Set(['refused', 'conflict', 'undone', 'dropped']);

export const originOf = ({ id, kin = id, heirs = [id] }: Mine): Origin => ({ kin, heirs });

const family = (mine: readonly Mine[], { kin }: Origin) => {
  const own = mine.filter((e) => (e.kin ?? e.id) === kin);
  // "Keep mine" puts the same words over another change, under a number of its own.
  return [...own, ...mine.filter((e) => e.kind === 'edit' && e.kin === undefined && own.some((o) => o.id === e.of))];
};

/** Is this somebody else than the entry whose words stood in the form before it was emptied? Only when that one is still here and has another name. */
export const isOther = (mine: readonly Mine[], origin: Origin, { send }: Mine, name: string) => {
  const names = family(mine, origin).map((e) => e.send[name]);
  return names.length > 0 && names.every((n) => n !== undefined && n !== send[name]);
};

/** The numbers under which these words may be in the book, or may still get there. One that fell out of the list counts: nobody can say what became of it. */
export function mayBeIn(now: Now, session: Session, origin: Origin): string[] {
  const mine = session.mine();
  // Another tab can have gone to another shop, so both of them can still type.
  const open = [now.shopId, session.shop()?.shopId];
  const all = family(mine, origin);
  const out = (e: Mine) => {
    const job = jobOf(now, e.id);
    return job ? NOT_IN.has(job.state) : e.refused || (now.failed.get(e.id) ?? UNKNOWN) !== UNKNOWN || (!e.tried && !e.taken && !!e.shopId && !open.includes(e.shopId));
  };
  const missing = [...origin.heirs ?? [], ...all.flatMap((e) => e.heirs ?? [])].filter((id) => !mine.some((e) => e.id === id));
  return [...new Set([...all.filter((e) => !out(e)).map((e) => e.id), ...missing])];
}

/** Every entry with these words knows of the new number before that goes out, so another tab asks too. False: this browser has no room. */
export const tellAll = (session: Session, { kin }: Origin, heirs: string[]): boolean =>
  family(session.mine(), { kin }).every((e) => session.mark(e.id, { kin, heirs }));
