// What a question is about: the shop, its newest copy, and the copy, the entry or the cut itself, as the person saw them.
import type { Now } from '../../app/now';

export interface Asked<W = unknown> { shopId: string; head: number; about: W }
type Known = Pick<Now, 'page' | 'shopId'>;

const shopOf = ({ page, shopId }: Known) => shopId ?? page?.shopId;
/** The shop as this page shows it. Nothing while the page waits for a new picture: then nobody can be asked about it. */
export const placeOf = (now: Known): Omit<Asked, 'about'> | undefined =>
  (now.page && !now.page.needSnapshot && shopOf(now) === now.page.shopId ? { shopId: now.page.shopId, head: now.page.headRev } : undefined);

/** Does the question still stand? "waits" = nobody knows before the next picture of the shop, and until then no yes goes out. */
export function stands({ shopId, head }: Omit<Asked, 'about'>, now: Known, same: () => boolean): 'yes' | 'waits' | 'no' {
  const here = shopOf(now);
  if (here !== undefined && here !== shopId) return 'no';
  const place = placeOf(now);
  // A book never goes back to a smaller number, so a higher one is proof enough, also without the picture.
  if (!place) return (now.page?.headRev ?? 0) > head ? 'no' : 'waits';
  return place.head === head && same() ? 'yes' : 'no';
}
