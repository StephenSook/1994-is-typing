// What happened to each box of one entry. Only the rows of an entry show it, and they come after the first screen.
import type { Page } from '../phone/page';
import { jobOf, provenBy, savedBy, type Now } from './now';

type Phases = Page['boxes'] extends ReadonlyMap<string, infer P> ? P : never;
const NOTHING: Phases = new Map();

/** What happened to each box of one job. The live line forgets it at every new start, so a saved job reads it from its receipt. */
export function phasesOf(now: Now, id: string): Phases {
  const live = now.page?.boxes.get(id) ?? NOTHING;
  const job = jobOf(now, id);
  // Nobody could tell what is in the file, so no box has a tick.
  if (job?.state === 'unsure' || (job?.state === 'saved' && provenBy(now, job) === 'unsure')) return new Map([...live].filter(([, phase]) => phase !== 'matched'));
  const receipt = savedBy(now, job);
  if (!receipt) return live;
  const all = new Map(live);
  for (const { key, asked, found } of receipt.fields) if (asked !== undefined && found === asked && live.get(key) !== 'changed') all.set(key, 'matched');
  return all;
}
