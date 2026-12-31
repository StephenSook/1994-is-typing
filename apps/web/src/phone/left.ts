import type { Unsent } from '../session';
import type { Said } from '../words/use';

/** What no shop said yes to, in words that never mix the three: never sent, nobody knows, refused. Empty when there is none. */
export const unsentWords = ({ never, unknown, refused }: Unsent, t: Said['t']): string => [
  never && t('forgetUnsent', { count: never }), unknown && `${t('unsure')}: ${unknown}`, refused && `${t('dropped')}: ${refused}`,
].filter(Boolean).join('. ');
