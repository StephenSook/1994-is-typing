import { useEffect, useState } from 'react';
import type { Now } from '../../app/now';
import type { WindowId } from './windows';

/** So long nobody touched anything. */
export const IDLE_MS = 45000;
const TOUCHES = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
const LIVE = new Set(['waiting', 'typing', 'checking']);

/** Nothing on the desk that somebody could be reading: no window, no entry in the line, and nobody at the old keyboard. */
export const emptyDesk = ({ page }: Pick<Now, 'page'>, open: readonly WindowId[]) =>
  open.length === 0 && page?.keyboard?.holder !== 'person' && ![...(page?.jobs.values() ?? [])].some((job) => LIVE.has(job.state));

/** True after a while without a touch. Any touch ends it at once. Never for a visitor who asked for less movement. */
export function useIdle(may: boolean): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!may) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let wait: ReturnType<typeof setTimeout>;
    const touched = () => {
      setIdle(false);
      clearTimeout(wait);
      if (!reduced?.matches) wait = setTimeout(() => setIdle(true), IDLE_MS);
    };
    reduced?.addEventListener('change', touched);
    touched();
    for (const name of TOUCHES) window.addEventListener(name, touched, { passive: true });
    return () => {
      reduced?.removeEventListener('change', touched);
      clearTimeout(wait);
      setIdle(false);
      for (const name of TOUCHES) window.removeEventListener(name, touched);
    };
  }, [may]);
  return may && idle;
}
