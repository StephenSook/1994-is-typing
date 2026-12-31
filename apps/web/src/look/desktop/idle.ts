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
    if (!may || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    let wait: ReturnType<typeof setTimeout>;
    const touched = () => {
      setIdle(false);
      clearTimeout(wait);
      wait = setTimeout(() => setIdle(true), IDLE_MS);
    };
    touched();
    for (const name of TOUCHES) window.addEventListener(name, touched, { passive: true });
    return () => {
      clearTimeout(wait);
      setIdle(false);
      for (const name of TOUCHES) window.removeEventListener(name, touched);
    };
  }, [may]);
  return may && idle;
}
