import { useEffect } from 'react';
import type { DeskActs } from './types';

/** An open window says which entries it draws. Only about those the shop is asked. */
export function useSeen({ see }: DeskActs, place: string, ids: readonly string[]) {
  const all = ids.join();
  useEffect(() => {
    see?.(place, all ? all.split(',') : []);
    return () => see?.(place);
  }, [see, place, all]);
}
