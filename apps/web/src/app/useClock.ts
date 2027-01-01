import { useSyncExternalStore } from 'react';

const everySecond = (tell: () => void) => { const id = setInterval(tell, 1000); return () => clearInterval(id); };
const never = () => () => undefined;

/** Whole seconds until a moment, and never less than none. */
export function useLeft(until: number | undefined): number | undefined {
  return useSyncExternalStore(until === undefined ? never : everySecond, () => (until === undefined ? undefined : Math.max(0, Math.ceil((until - Date.now()) / 1000))));
}

let [gone, ran, day] = [0, 0, 0];
/**
 * A time that only goes forward, also when somebody sets the clock. A browser can stop its own one while the computer sleeps, and the time of day goes on
 * then. So the larger step of the two counts.
 */
export function steady(): number {
  const [r, d] = [performance.now(), Date.now()];
  if (!day) [gone, ran, day] = [r, r, d];
  gone += Math.max(0, r - ran, d - day);
  [ran, day] = [r, d];
  return gone;
}

/** Whole seconds since a moment. It ticks only while there is such a moment, so a quiet page does nothing. */
export function useClock(since: number | undefined, now: () => number = Date.now): number | undefined {
  return useSyncExternalStore(since === undefined ? never : everySecond, () => (since === undefined ? undefined : Math.max(0, Math.floor((now() - since) / 1000))));
}
