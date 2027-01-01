import { useState } from 'react';
import type { Now } from '../../app/now';
import { placeOf, stands, type Asked } from './asked';

/** One question of the page. It ends by itself when the shop, its book or what the person saw is not the same any more. */
export function useAsked<W>(now: Now, same: (about: W) => boolean) {
  const [asked, setAsked] = useState<Asked<W>>();
  const [over, setOver] = useState(false);
  const at = asked && stands(asked, now, () => same(asked.about));
  if (at === 'no') { setAsked(undefined); setOver(true); }
  const place = placeOf(now);
  return {
    asked: at === 'no' ? undefined : asked,
    /** A yes cannot go out now. */
    waits: at === 'waits',
    /** The last question ended because something changed. */
    over,
    /** The newest copy, when the page knows it. */
    head: place?.head,
    ask(about: W) { if (place) { setAsked({ ...place, about }); setOver(false); } },
    leave: () => setAsked(undefined),
  };
}
