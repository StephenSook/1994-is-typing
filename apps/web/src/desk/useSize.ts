import { useSyncExternalStore } from 'react';

const watch = (tell: () => void) => { window.addEventListener('resize', tell); return () => window.removeEventListener('resize', tell); };

/** The size of the page. */
export function useSize(): readonly [number, number] {
  const width = useSyncExternalStore(watch, () => window.innerWidth);
  const height = useSyncExternalStore(watch, () => window.innerHeight);
  return [width, height];
}

/** How much bigger the person has set the text. 1 is normal, 2 is 200%. */
export const useTextScale = () => useSyncExternalStore(watch, () => (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16);

export type Layout = 'room' | 'flat' | 'phone';

/** The room needs space for both screens at their real size. Without it, the desk is flat. */
export function layoutFor(width: number, height: number): Layout {
  if (width < 1000) return 'phone';
  return width >= 1240 && height >= 700 ? 'room' : 'flat';
}
