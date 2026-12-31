import { JobInSnapshot, type JobKind } from '@1994/contract';

// A bad reply does not tell us whether the database accepted the job.
export class UnclearAnswer extends Error {}
/** The database has no job with this number in this shop. */
export class NoSuchJob extends UnclearAnswer {}

export function cloudAnswer(data: unknown, id: string, kind?: JobKind) {
  if (data === null) throw new NoSuchJob('No such job');
  const answer = JobInSnapshot.safeParse(data).data;
  if (!answer || answer.id !== id || (kind && answer.kind !== kind)) throw new UnclearAnswer('Wrong job answer');
  const { receipt } = answer;
  if (receipt && (receipt.place !== 'cloud' || receipt.jobId !== id || receipt.kind !== answer.kind)) {
    throw new UnclearAnswer('Wrong receipt');
  }
  return answer;
}
