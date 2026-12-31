// An entry belongs to the shop it was written for. These are the only rules that let it go anywhere.
import type { Mine } from '../session';
import type { Now } from './now';

/** `guest` = a copy that this browser opened for this visitor. A shop that people joined is not one. */
export interface OpenShop { shopId: string; guest: boolean }

/**
 * May this entry go out without a new tap of the person?
 * An entry from before this phone had a shop goes to the visitor's own copy, and to no real shop: there somebody must say yes first.
 * A change of a record without a shop goes nowhere, because we do not know whose record it was.
 */
export function goesByItself(entry: Mine, shop: OpenShop): boolean {
  if (entry.shopId) return entry.shopId === shop.shopId;
  return shop.guest && entry.kind === 'add' && !entry.row;
}

/** True when the shop of this entry is gone. Nothing will type it in any more. */
export const shopEnded = (now: Pick<Now, 'link' | 'shopId'>, entry: Mine): boolean =>
  !!entry.shopId && (entry.shopId === now.shopId ? now.link === 'ended' : !!now.shopId);
