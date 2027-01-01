// Reads one message of the live line, entry by entry. A bad part is never thrown away in silence, because what stands on the screen could
// then stay wrong: docs/plan/CONTRACT.md, "Reading the live line".
import { fromText, JobInSnapshot, LiveEvent } from '@1994/contract';
import { MOST } from './limit';
import type { Damaged } from './proofs';
import type { Page } from './store';

export type Unread = ReadonlyMap<JobInSnapshot, Damaged>;
/** unread: the words in it that are only a mark, because nobody could read what stood there, each with its state when that one could be read. lost: nobody can tell what it said, so what is on the screen may be wrong. */
export type Heard = { event: LiveEvent; unread?: Unread } | { lost: true } | { lost?: undefined; event?: undefined };

const Id = JobInSnapshot.shape.id;
const Version = JobInSnapshot.shape.stateVersion;
const Kind = JobInSnapshot.shape.kind;
const State = JobInSnapshot.shape.state;
/** A state says something only together with its version. Without a kind it can be an undo or a restore. */
const left = (job: Record<string, unknown>, page: Page): Damaged => ({
  ...(Version.safeParse(job.stateVersion).success && { state: State.safeParse(job.state).data }), ...(!Kind.safeParse(job.kind).success && !page.jobs.has(String(job.id)) && { any: true as const }),
});
const fields = (value: unknown): Record<string, unknown> => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/**
 * What is left of an entry that nobody can read: its number, its version, and that nobody can tell. When the version cannot be read either, it can be
 * about the newest one that anybody knows: the page, or the same message in another place.
 */
function noWord(job: Record<string, unknown>, page: Page, beside: readonly JobInSnapshot[] = []): JobInSnapshot | undefined {
  const id = Id.safeParse(job.id).data;
  if (!id) return;
  const stateVersion = Version.safeParse(job.stateVersion).data ?? Math.max(1, page.book.get(id)?.version ?? 0, ...beside.filter((j) => j.id === id).map((j) => j.stateVersion));
  return { id, kind: page.jobs.get(id)?.kind ?? Kind.safeParse(job.kind).data ?? 'add', state: 'unsure', stateVersion };
}

/** A letter can take three bytes, so only a long text is counted byte by byte. */
const fits = (text: string) => text.length * 3 <= MOST || (text.length <= MOST && new TextEncoder().encode(text).length <= MOST);

export function hear(data: unknown, page: Page): Heard {
  let value: unknown;
  try { value = typeof data === 'string' && fits(data) ? fromText(data) : undefined; } catch { /* said below */ }
  const whole = LiveEvent.safeParse(value).data;
  if (whole) return whole.shopId === page.shopId ? { event: whole } : {};
  const said = fields(value);
  // A word about another shop, or from a machine that is over, is none of ours, whatever else is wrong with it.
  const { shopId, fence, seq, headRev } = said;
  if (Id.safeParse(shopId).success && shopId !== page.shopId) return {};
  if (Version.safeParse(fence).success && (fence as number) < page.fence) return {};

  if (said.t === 'job') {
    const job = noWord(said, page);
    const event = job && LiveEvent.safeParse({ shopId, fence, seq, headRev, t: 'job', ...job }).data;
    return event?.t === 'job' ? { event, unread: new Map([[event, left(said, page)]]) } : { lost: true };
  }
  if (said.t !== 'snapshot' || !Array.isArray(said.jobs)) return { lost: true };
  const frame = LiveEvent.safeParse({ ...said, jobs: [] }).data;
  if (frame?.t !== 'snapshot') return { lost: true };
  const jobs: JobInSnapshot[] = [];
  const damaged: unknown[] = [];
  for (const one of said.jobs as unknown[]) {
    const alone = LiveEvent.safeParse({ ...frame, jobs: [one] }).data;
    if (alone?.t === 'snapshot') jobs.push(...alone.jobs); else damaged.push(one);
  }
  const unread = damaged.map((one) => noWord(fields(one), page, jobs));
  if (!unread.every((job) => job !== undefined)) return { lost: true };
  // Each entry can be read, and the picture is refused: it names more of them than a shop can have. So nobody can tell which ones are right.
  const all = { ...frame, jobs: [...jobs, ...unread] };
  if (!damaged.length || !LiveEvent.safeParse(all).success) return { lost: true };
  return { event: all, unread: new Map(unread.map((job, n) => [job, left(fields(damaged[n]), page)])) };
}
