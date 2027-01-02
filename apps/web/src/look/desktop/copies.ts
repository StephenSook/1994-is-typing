import type { Form, ReceiptView } from '@1994/contract';
import { provenBy, type Now } from '../../app/now';
import { seenOf } from '../../phone/view/checks';

type Known = Pick<Now, 'page'>;

/** A saved entry left a copy of the shop's files. These are the ones this page heard of, the newest first. */
export function copiesOf(now: Known): ReceiptView[] {
  const byRev = new Map<number, ReceiptView>();
  for (const job of now.page?.jobs.values() ?? []) {
    const receipt = provenBy(now, job);
    if (receipt) byRev.set(receipt.rev, receipt);
  }
  return [...byRev.values()].sort((a, b) => b.rev - a.rev);
}

/** The entries that these windows can show, the newest first. Their receipts come only with an answer, so the shop is asked about them while such a window is open. */
export const savedIds = ({ page }: Known) => [...(page?.jobs.values() ?? [])].filter((job) => job.state === 'saved' || job.state === 'undone').map((job) => job.id).reverse();
/** The newest saved entry whose words this person may read, with only the boxes that they may see. */
export const lastProof = (now: Known, form: Form) => copiesOf(now).map((r) => seenOf(r, form.fields)).find((r) => r.fields.length > 0);
