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

export type Layout = 'flat' | 'phone';

/** The height of the bar, and the width of the phone's place beside the desk. desk.css holds the same numbers. */
export const BAR = 48;
export const COLUMN = { slab: 408, flat: 352 };
/** From here on the phone lies on the desk as a thing with its own frame. */
export const isSlab = (width: number) => width >= 1200;

/** Both screens lie side by side when each has its real size. If not, the old screen goes above the form. */
export function layoutFor(width: number, height: number): Layout {
  return width < 1000 || height < 480 ? 'phone' : 'flat';
}
