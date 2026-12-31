import { CloudJob, type JobInSnapshot } from '@1994/contract';
import { ZodError } from 'zod';
import { cloudAnswer, NoSuchJob, UnclearAnswer } from './answer';

export interface Delivery {
  shopId: string;
  send: (job: CloudJob) => Promise<JobInSnapshot>;
  readJob: (id: string, shopId: string) => Promise<JobInSnapshot>;
}

// A damaged entry must still be available to the page.
export interface FailedJob {
  job: unknown;
  reason: string;
}

type Result = { answer: JobInSnapshot } | { failed: FailedJob } | { pendingRead: CloudJob } | { sendAgain: CloudJob } | { retry: unknown };

const temporary = new Set([
  'DB_UNAVAILABLE', 'DATABASE_UNAVAILABLE', 'DATABASE_CONNECTION_LIMIT', 'DB_ASLEEP',
  '40001', '40P01', '55P03', '57014', '57P01', '57P02', '57P03', '53300',
  'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'ERR_NETWORK',
]);

function permanentReason(error: unknown) {
  if (!error || typeof error !== 'object') return;
  const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined;
  const code = 'code' in error && typeof error.code === 'string' ? error.code : '';
  // 401: the sign-in ran out. The jobs wait on the phone until the person signs in again.
  if (status === 0 || status === 401 || status === 408 || status === 429 || (status && status >= 500)) return;
  if (temporary.has(code) || code.startsWith('08')) return;
  // Keep database codes, never raw error text that could contain private data.
  if (code) return code;
  if (status && status >= 400) return String(status);
}

export async function deliverOne(entry: unknown, options: Delivery): Promise<Result> {
  const checking = entry !== null && typeof entry === 'object' && 'pendingRead' in entry;
  const job = CloudJob.safeParse(checking ? entry.pendingRead : entry).data;
  if (!job) return { failed: { job: entry, reason: 'Invalid job' } };
  if (job.shopId !== options.shopId) return { failed: { job, reason: 'Wrong shop' } };
  try {
    const reply = checking ? await options.readJob(job.id, job.shopId) : await options.send(job);
    return { answer: cloudAnswer(reply, job.id, job.kind) };
  } catch (error) {
    // The database keeps one job for each number, so sending it again is safe.
    if (checking && error instanceof NoSuchJob) return { sendAgain: job };
    if (error instanceof UnclearAnswer || error instanceof ZodError || error instanceof SyntaxError) {
      if (!checking) return { pendingRead: job };
      return { failed: { job, reason: error instanceof UnclearAnswer ? error.message : 'Invalid job answer' } };
    }
    const reason = permanentReason(error);
    return reason ? { failed: { job, reason } } : { retry: error };
  }
}
