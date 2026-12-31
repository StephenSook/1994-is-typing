import type { ReceiptView } from '@1994/contract';
import { provenBy, type Now } from '../../app/now';

type Known = Pick<Now, 'mine' | 'phone' | 'page'>;

/** A saved entry left a copy of the shop's files. These are the ones this page heard of, the newest first. */
export function copiesOf(now: Known): ReceiptView[] {
  const byRev = new Map<number, ReceiptView>();
  for (const job of now.page?.jobs.values() ?? []) {
    const receipt = job.state === 'saved' || job.state === 'undone' ? provenBy(now, job) : undefined;
    if (receipt && receipt !== 'unsure') byRev.set(receipt.rev, receipt);
  }
  return [...byRev.values()].sort((a, b) => b.rev - a.rev);
}

/** The newest saved entry whose words this person may read. */
export const lastProof = (now: Known) => copiesOf(now).find((r) => r.fields.length > 0);
