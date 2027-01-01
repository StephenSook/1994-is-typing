import type { Form, ReceiptView } from '@1994/contract';
import { provenBy, type Now } from '../../app/now';
import { fieldsFor } from '../../app/reader';
import { seenOf } from '../../phone/view/checks';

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

/** The newest saved entry whose words this person may read, with only the boxes that they may see. */
export const lastProof = (now: Known, form: Form) => copiesOf(now).map((r) => seenOf(r, fieldsFor(form, 'guest'))).find((r) => r.fields.length > 0);
