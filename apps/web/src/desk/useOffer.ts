import { useEffect, useState } from 'react';
import { ran, useClock } from '../app/useClock';
import type { DeskState } from './types';
import { offersPractice, vainFrom } from './whatNow';

/** So many seconds after somebody looks at the page again nothing new is offered. In most cases the line is back by then, and nothing has to jump. */
const CALM = 3;

/** Is the practice copy offered now, in place of an old computer that does not come? */
export function useOffer({ now, act }: Pick<DeskState, 'now' | 'act'>): boolean {
  const inVain = useClock(vainFrom(now));
  /** When somebody looked again. 0: nobody looks now. */
  const [back, setBack] = useState<number>();
  useEffect(() => {
    const look = () => setBack(document.visibilityState === 'visible' ? ran() : 0);
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  const looks = useClock(back || undefined) ?? 0;
  const [stood, setStood] = useState(false);
  const wanted = !!act.practise && offersPractice(now, inVain);
  // One that stands there already stays. And where nobody waits for a line there is nothing that could come back in that time.
  const waits = now.link === 'lost' || now.link === 'opening';
  const offers = wanted && (stood || !waits || back === undefined || (back > 0 && looks >= CALM));
  if (offers !== stood) setStood(offers);
  return offers;
}
