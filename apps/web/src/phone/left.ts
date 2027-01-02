import type { Mine } from '../session';
import type { Said } from '../words/use';

/** Entries without a good end, apart: they never left this phone, they left it and nobody knows here how they end, or the shop said no. */
export interface Unsent { never: number; unknown: number; refused: number }

/**
 * What goes with this browser. An entry that is surely saved or undone, or that the person saw there, does not count. One that the shop has and that has no
 * end yet does: it may go on there, but here nobody hears of it any more.
 */
export function unsentOf(all: readonly Mine[]): Unsent {
  const open = (e: Mine) => !e.sample && (e.kind === 'add' || e.kind === 'edit') && e.noted !== 'there' && (!e.taken || e.gone || typeof e.heard?.on !== 'object');
  const count = { never: 0, unknown: 0, refused: 0 };
  for (const e of new Map(all.map((e) => [e.id, e])).values()) {
    if (open(e)) count[e.refused || (e.taken && ['refused', 'conflict', 'dropped'].includes(e.heard?.state ?? '')) ? 'refused' : e.tried || e.taken ? 'unknown' : 'never']++;
  }
  return count;
}

/** In words that never mix the three. Empty when there is none. */
export function unsentWords(all: readonly Mine[], t: Said['t']): string {
  const { never, unknown, refused } = unsentOf(all);
  return [never && t('forgetUnsent', { count: never }), unknown && `${t('unsure')}: ${unknown}`, refused && `${t('dropped')}: ${refused}`].filter(Boolean).join('. ');
}
