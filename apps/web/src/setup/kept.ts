// What the person told about their shop, for the time between a page that broke and the next load. Nothing out of their files is in it, not even a name.
import { LETTERS, QUESTIONS, type Asked } from '../extras/fit/rules';
import type { Answers } from '../extras/fit/verdict';
import { told } from '../app/tabStore';
import { given, type Shop } from './shop';
import type { Owner } from './upload';

interface Told { answers: Answers; owner: Owner; left: boolean }

/** "Forget everything" in another tab. This page stays as it is, and writes nothing down any more. */
let over = false;
addEventListener('storage', (e) => { if (e.key === null) { over = true; told.forget(); } });

/** A sample is never the person's own shop. What stood there before it is. */
export function tellNow(shop: Shop) {
  if (over) return;
  const own = shop.mine ?? shop;
  const { folder, answers, owner, left } = own;
  told.drawn(() => (given({ ...own, screen: { state: 'none' } }) ? { answers, owner, left: left || folder.state !== 'none' } satisfies Told : undefined));
}
/** `left`: the answers were given for a folder that is gone now, so the next one starts without them, as always. */
export function toldBefore(): Pick<Shop, 'answers' | 'owner' | 'left'> | undefined {
  try {
    const { answers, owner, left } = told.before() as Told;
    const known = Object.entries(answers).every(([point, value]) => (point === 'letters' ? Object.hasOwn(LETTERS, value) : (QUESTIONS[point as Asked] as readonly string[]).includes(value)));
    return known && [owner.maker, owner.country, owner.zone, owner.drive].every((v) => typeof v === 'string') ? { answers, owner, ...(left && { left: true as const }) } : undefined;
  } catch { return undefined; }
}
