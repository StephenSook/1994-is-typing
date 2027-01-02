import { useSyncExternalStore } from 'react';

const everySecond = (tell: () => void) => { const id = setInterval(tell, 1000); return () => clearInterval(id); };
const never = () => () => undefined;

/** Milliseconds that this page is open. Nobody can set it, so what a person reads as seconds is counted with it. */
export const ran = () => performance.now();
/** Whole seconds until a moment, and never less than none. `now`: the time of whoever named the moment. */
export function useLeft(until: number | undefined, now: () => number): number | undefined {
  return useSyncExternalStore(until === undefined ? never : everySecond, () => (until === undefined ? undefined : Math.max(0, Math.ceil((until - now()) / 1000))));
}

/** Whole seconds since a moment. It ticks only while there is such a moment, so a quiet page does nothing. */
export function useClock(since: number | undefined, now: () => number = ran): number | undefined {
  return useSyncExternalStore(since === undefined ? never : everySecond, () => (since === undefined ? undefined : Math.max(0, Math.floor((now() - since) / 1000))));
}
