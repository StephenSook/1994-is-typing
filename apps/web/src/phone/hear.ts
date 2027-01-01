// Reads one message of the live line, entry by entry. A bad part is never thrown away in silence, because what stands on the screen could
// then stay wrong: docs/plan/CONTRACT.md, "Reading the live line".
import { JobInSnapshot, LiveEvent } from '@1994/contract';
import { MOST } from './limit';
import type { Page } from './store';

/** unread: entries that the message names and says nothing readable about. lost: nobody can tell what it said, so what is on the screen may be wrong. */
export type Heard = { event: LiveEvent; unread?: ReadonlySet<string> } | { lost: true } | { lost?: undefined; event?: undefined };

const Id = JobInSnapshot.shape.id;
const Version = JobInSnapshot.shape.stateVersion;
const Kind = JobInSnapshot.shape.kind;
const fields = (value: unknown): Record<string, unknown> => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/** What is left of an entry that nobody can read: its number, and that nobody can tell. It never goes back behind a version that was known. */
function noWord(job: Record<string, unknown>, page: Page): JobInSnapshot | undefined {
  const id = Id.safeParse(job.id).data;
  if (!id) return;
  const old = page.jobs.get(id);
  const stateVersion = Math.max(1, old?.stateVersion ?? 0, page.omitted.get(id) ?? 0, Version.safeParse(job.stateVersion).data ?? 0);
  return { id, kind: old?.kind ?? Kind.safeParse(job.kind).data ?? 'add', state: 'unsure', stateVersion };
}

export function hear(data: unknown, page: Page): Heard {
  let value: unknown;
  try { value = typeof data === 'string' && data.length <= MOST ? JSON.parse(data) : undefined; } catch { /* said below */ }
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
    return event ? { event, unread: new Set([job!.id]) } : { lost: true };
  }
  if (said.t !== 'snapshot' || !Array.isArray(said.jobs)) return { lost: true };
  const frame = LiveEvent.safeParse({ ...said, jobs: [] }).data;
  if (frame?.t !== 'snapshot') return { lost: true };
  const unread = new Map<string, JobInSnapshot>();
  const jobs: JobInSnapshot[] = [];
  for (const one of said.jobs as unknown[]) {
    const alone = LiveEvent.safeParse({ ...frame, jobs: [one] }).data;
    if (alone?.t === 'snapshot') { jobs.push(...alone.jobs); continue; }
    const job = noWord(fields(one), page);
    if (!job) return { lost: true };
    unread.set(job.id, job);
  }
  return { event: { ...frame, jobs: [...jobs.filter((j) => !unread.has(j.id)), ...unread.values()] }, unread: new Set(unread.keys()) };
}
