import { CloudJob, type JobAnswer } from '@1994/contract';
import { ZodError } from 'zod';
import { UNKNOWN } from '../session';
import { cloudAnswer, draftOf, NoSuchJob, UnclearAnswer } from './answer';

export interface Delivery {
  shopId: string;
  send: (job: CloudJob) => Promise<JobAnswer>;
  readJob: (id: string, shopId: string) => Promise<JobAnswer>;
}

// A damaged entry must still be available to the page.
export interface FailedJob {
  job: unknown;
  reason: string;
}

type Result = { answer: JobAnswer } | { failed: FailedJob } | { pendingRead: CloudJob; refused?: string } | { again: CloudJob } | { retry: unknown };

const temporary = new Set([
  'DB_UNAVAILABLE', 'DATABASE_UNAVAILABLE', 'DATABASE_CONNECTION_LIMIT', 'DB_ASLEEP',
  '40001', '40P01', '55P03', '57014', '57P01', '57P02', '57P03', '53300',
  'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'ERR_NETWORK',
]);

/** Why a shop said a clear no, or nothing when the same thing can still go well later. */
export function permanentReason(error: unknown) {
  if (!error || typeof error !== 'object') return;
  const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined;
  const code = 'code' in error && typeof error.code === 'string' ? error.code : '';
  // 401: the sign-in ran out. The jobs wait on the phone until the person signs in again. 410: the shop is over, and that says nothing about an entry.
  if (status === 0 || status === 401 || status === 410 || status === 408 || status === 429 || (status && status >= 500)) return;
  if (temporary.has(code) || code.startsWith('08')) return;
  // Keep database codes, never raw error text that could contain private data.
  if (code) return code;
  if (status && status >= 400) return String(status);
}

/**
 * An entry in the line: as it was written, or with what is known about an earlier send. `tried` = it went out, and no answer came
 * before the page ended or the line broke. `pendingRead` = an answer came that settles nothing. Both are asked about before anything goes again.
 * `again` = the shop said that it does not have it, so it may go once more. That it went out before stays true all the same, because the
 * first send can still arrive. `refused` = what the shop said to a later send. It counts only when the shop then does not have the number.
 */
export function inLine(entry: unknown) {
  const known = entry !== null && typeof entry === 'object' ? entry : {};
  if ('pendingRead' in known) return { went: 'unclear' as const, body: known.pendingRead, refused: 'refused' in known ? String(known.refused) : undefined };
  if ('tried' in known) return { went: 'silent' as const, body: known.tried };
  if ('again' in known) return { went: undefined, before: true, body: known.again };
  return { went: undefined, body: entry };
}

export async function deliverOne(entry: unknown, options: Delivery): Promise<Result> {
  const { went, before, body, refused } = inLine(entry);
  const job = CloudJob.safeParse(body).data;
  if (!job) return { failed: { job: body, reason: 'Invalid job' } };
  if (job.shopId !== options.shopId) return { failed: { job, reason: 'Wrong shop' } };
  try {
    const reply = went ? await options.readJob(job.id, job.shopId) : await options.send(job);
    cloudAnswer(reply, { id: job.id, shopId: job.shopId, kind: job.kind, draftId: draftOf(job) });
    return { answer: reply };
  } catch (error) {
    // Only now is it known that the shop does not have it. The number stays the same.
    if (went && error instanceof NoSuchJob) return refused ? { failed: { job, reason: refused } } : { again: job };
    if (error instanceof UnclearAnswer || error instanceof ZodError || error instanceof SyntaxError) {
      if (!went) return { pendingRead: job };
      return { failed: { job, reason: UNKNOWN } };
    }
    const reason = permanentReason(error);
    if (!reason) return { retry: error };
    // A shop that says no now can still have the entry from an earlier send. Only an answer about that number settles it.
    if (before) return { pendingRead: job, refused: reason };
    return { failed: { job, reason: went ? UNKNOWN : reason } };
  }
}
