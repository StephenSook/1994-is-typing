import { JobInSnapshot, type JobKind } from '@1994/contract';

// A bad reply does not tell us whether the database accepted the job.
export class UnclearAnswer extends Error {}

export function cloudAnswer(data: unknown, id: string, kind?: JobKind) {
  const answer = JobInSnapshot.safeParse(data).data;
  if (!answer || answer.id !== id || (kind && answer.kind !== kind)) throw new UnclearAnswer('Wrong job answer');
  const { receipt } = answer;
  if (receipt && (receipt.place !== 'cloud' || receipt.jobId !== id || receipt.kind !== answer.kind)) {
    throw new UnclearAnswer('Wrong receipt');
  }
  return answer;
}
