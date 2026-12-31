// When an entry was saved, as this page heard it. No answer of the shop carries a time yet, so an entry that was saved
// while nobody listened has none, and nothing is guessed. It lives as long as the page.
import { useEffect, useSyncExternalStore } from 'react';
import { settled, type Now } from '../../app/now';

type Known = Pick<Now, 'page'>;
let times: ReadonlyMap<string, number> = new Map();
let last: Now['page'] = null;
const heard = new Set<() => void>();

/** Which entries became saved between these two pictures of the shop, with somebody listening the whole time. */
export function savedBetween(before: Now['page'], { page }: Known): string[] {
  // After a gap the page only learns what happened, and not when.
  if (!before || !page || before === page || before.needSnapshot || before.shopId !== page.shopId || before.fence !== page.fence) return [];
  return [...page.jobs.values()].filter((job) => {
    const was = before.jobs.get(job.id);
    return job.state === 'saved' && !!was && !settled(was);
  }).map((job) => job.id);
}

export function note(now: Known, at = Date.now()) {
  const fresh = savedBetween(last, now).filter((id) => !times.has(id));
  last = now.page;
  if (!fresh.length) return;
  times = new Map([...times, ...fresh.map((id) => [id, at] as const)]);
  for (const tell of heard) tell();
}

const listen = (tell: () => void) => { heard.add(tell); return () => void heard.delete(tell); };
export const useTimes = () => useSyncExternalStore(listen, () => times);

/** Listens as long as the old computer is on the page. */
export function Listener({ now }: { now: Now }) {
  useEffect(() => note(now), [now]);
  return null;
}
