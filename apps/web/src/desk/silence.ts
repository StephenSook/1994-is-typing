import type { Now } from '../app/now';

/** Without a word for this long the picture may be old. While it types a word comes with every letter. */
const QUIET = { busy: 4000, resting: 30000 };

/** Milliseconds without a word, when that is long enough to matter. */
export function silence({ page, phone }: Now, seconds: number | undefined): number | undefined {
  if (!page?.screen || seconds === undefined) return undefined;
  const local = phone.mode === 'practice'; // A computer in this browser cannot lose its connection.
  const busy = [...page.jobs.values()].some((j) => j.state === 'typing' || j.state === 'checking');
  const quiet = seconds * 1000;
  return !local && quiet > (busy ? QUIET.busy : QUIET.resting) ? quiet : undefined;
}
