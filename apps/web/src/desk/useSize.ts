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

/**
 * Where a person is. Standing in the room: `room` has both screens in one picture, `stack` has the room above the form.
 * Sitting at the old computer: `flat` is its desktop beside the phone, `phone` is a strip of the old screen above the form.
 */
export type Layout = 'room' | 'stack' | 'flat' | 'phone';

/** The height of the bar, and the width of the phone's place beside the desk. app.css holds the same numbers. */
export const BAR = 48;
export const COLUMN = { big: 612, slab: 408, flat: 352 };
/** From here on the phone lies on the desk as a thing with its own frame. On a very large screen it is half as large again, as it is in the room. */
export const slabOf = (width: number, height: number): 'big' | 'slab' | undefined => (width >= 2400 && height >= 1250 ? 'big' : width >= 1200 ? 'slab' : undefined);

/** How a window of this size shows the whole room. Null: there is no space for it beside or above the form. */
export function roomFor(width: number, height: number): 'room' | 'stack' | null {
  if (width >= 1100) return height >= 620 ? 'room' : null;
  return width >= 768 && height >= 960 ? 'stack' : null;
}

/** The height of the room above the form. app.css holds the same rule. */
export const roomHeight = (height: number) => Math.round(Math.min(Math.max(height * 0.54, 620), 760));

/** Sitting: both screens lie side by side when each has its real size. If not, the old screen goes above the form. */
export function layoutFor(width: number, height: number, sitting: boolean): Layout {
  return (!sitting && roomFor(width, height)) || (width < 1000 || height < 480 ? 'phone' : 'flat');
}
