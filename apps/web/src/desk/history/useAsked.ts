import { useState } from 'react';
import type { Now } from '../../app/now';

const placeOf = ({ page, shopId }: Now) => ({ head: page?.headRev, shopId: shopId ?? page?.shopId });

/** A question about putting a copy back. It is about the shop as the person saw it, so it ends when that shop is another one or has a newer book. */
export function useAsked(now: Now) {
  const [asked, setAsked] = useState<{ rev: number; head: number; shopId: string }>();
  const [over, setOver] = useState(false);
  const { head, shopId } = placeOf(now);
  // While the line is away nothing is known, so nothing is said. The shop itself compares the number of the book once more.
  const counts = !asked || ((shopId ?? asked.shopId) === asked.shopId && (head ?? asked.head) === asked.head);
  if (!counts) { setAsked(undefined); setOver(true); }
  return {
    asked: counts ? asked : undefined,
    /** The last question ended because the shop changed. */
    over,
    ask(rev: number) { if (head !== undefined && shopId) { setAsked({ rev, head, shopId }); setOver(false); } },
    leave: () => setAsked(undefined),
  };
}
