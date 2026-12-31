import type { ReceiptView } from '@1994/contract';
import type { Now } from '../../app/now';

/** A saved entry left a copy of the shop's files. These are the ones this page heard of, the newest first. */
export function copiesOf({ page }: Pick<Now, 'page'>): ReceiptView[] {
  const byRev = new Map<number, ReceiptView>();
  for (const { state, receipt } of page?.jobs.values() ?? []) if ((state === 'saved' || state === 'undone') && receipt) byRev.set(receipt.rev, receipt as ReceiptView);
  return [...byRev.values()].sort((a, b) => b.rev - a.rev);
}

/** The newest saved entry whose words this person may read. */
export const lastProof = (now: Pick<Now, 'page'>) => copiesOf(now).find((r) => r.fields.length > 0);
