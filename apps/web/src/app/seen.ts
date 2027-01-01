// What was on the screen when a button asked for something. That goes out, and never a newer number that nobody saw.
import type { Mode } from '@1994/contract';
import { jobOf, type Now } from './now';

export interface Seen {
  readonly shopId?: string; readonly mode?: Mode;
  readonly epoch: number; readonly fence: number;
  /** The version of the book. */
  readonly head: number;
  readonly jobId?: string; readonly stateVersion?: number;
}

export const seenNow = (now: Now, jobId?: string): Seen => Object.freeze({
  shopId: now.shopId, mode: now.phone.mode, epoch: now.epoch, fence: now.page?.fence ?? 0, head: now.page?.headRev ?? 0,
  ...(jobId !== undefined && { jobId, stateVersion: jobOf(now, jobId)?.stateVersion }),
});

/** May it still be asked for? `waits` = nobody knows before the next picture of the shop. */
export function stands(seen: Seen, now: Now): 'yes' | 'waits' | 'no' {
  const is = seenNow(now, seen.jobId);
  if (is.epoch !== seen.epoch || is.shopId !== seen.shopId || is.mode !== seen.mode || is.head !== seen.head) return 'no';
  if (!now.page || now.page.needSnapshot) return 'waits';
  return is.stateVersion === seen.stateVersion ? 'yes' : 'no';
}
