import { useClock } from '../app/useClock';
import type { DeskState } from './types';
import { offersPractice, vainFrom } from './whatNow';

/** Is the practice copy offered now, in place of an old computer that does not come? */
export function useOffer({ now, act }: Pick<DeskState, 'now' | 'act'>): boolean {
  const inVain = useClock(vainFrom(now));
  return !!act.practise && offersPractice(now, inVain);
}
