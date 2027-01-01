// The door to the practice copy. This file is all that the first page holds; the engine, the program and the checker
// come only after somebody asks for them.
//   const practice = await openPractice({ onEvent: (e) => page = receive(page, e, Date.now()) });
//   await practice.save(values);   says(page, id, { mode: 'practice', storedJobId: practice.stored().has(id) ? id : undefined })
import type { Options, Practice, Why } from './practice';

export type { Practice, SaveAnswer, Why } from './practice';
/** What it downloads, in bytes, as sent with gzip. test/local measures the built files against it. */
export const PRACTICE_BYTES = 1004700;
/** The same in megabytes, for the button of the offer. */
export const practiceSize = Math.round(PRACTICE_BYTES / 1e5) / 10;

export async function openPractice(options: Options): Promise<Practice> {
  const { load } = await import('./load');
  return load(options);
}
/** Empties this browser of the practice copy without starting it. For a book that is damaged. Not while another tab has it open. */
export async function clearPractice() {
  const { onlyHere, openKeep } = await import('./keep');
  const letGo = await onlyHere();
  try {
    const keep = await openKeep();
    try { await keep.clear(); } finally { keep.close(); }
  } finally { letGo(); }
}
/** Why it did not start, for the offer. */
export const whyNot = (error: unknown): Why | 'broken' => (error instanceof Error && 'why' in error ? (error.why as Why) : 'broken');
