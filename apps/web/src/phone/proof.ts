// Does a receipt prove the entry that it came with? The rule that looks into the receipt is in match.ts: it comes with store.ts, and no entry reaches the
// page without that one.
import type { Form, JobInSnapshot, Mode, ReceiptView } from '@1994/contract';
import type { Mine } from '../session';

/** What the form says about a receipt: its boxes, the file that a save writes, and where the key of the record stands. */
export type Told = Pick<Form, 'fields' | 'file' | 'rowKey'>;
/** The whole entry that this phone sent. `of` and `goneRow` only for one that takes another back. */
export type Sent = Pick<Mine, 'kind' | 'send' | 'of' | 'goneRow'> & { row?: Pick<NonNullable<Mine['row']>, 'key'> };
/** match.ts puts its rule in here: does the receipt agree with itself, and is it the one of this entry? */
export const judge: { fits?: (receipt: ReceiptView, sent?: Sent, form?: Told) => boolean } = {};

/** Undefined when nobody counted. */
export const newRows = ({ rowsBefore, rowsAfter }: ReceiptView) => (rowsBefore === undefined || rowsAfter === undefined ? undefined : rowsAfter - rowsBefore);

/** What this phone wrote down about the entry with this number. Nothing: it is not from this phone. */
export type Behind = (id: string) => Sent | undefined;
/** Where a receipt is read, and the entry it has to be about. */
export interface Reading { mode?: Mode; behind?: Behind; form?: Told }

/** Does this job bring the receipt that proves it? For one that was taken back the database needs none. A box that this person may not see is no doubt. */
export function fits({ id, kind, state, receipt, receiptTooLarge }: JobInSnapshot, { mode = 'cloud', behind, form }: Reading): boolean {
  const sent = behind?.(id);
  // Something else went out under this number, so it is no word about that.
  if (receiptTooLarge || (sent && sent.kind !== kind)) return false;
  if (!receipt) return state === 'undone';
  return receipt.jobId === id && receipt.kind === kind && receipt.place === mode && !!judge.fits?.(receipt as ReceiptView, sent, form);
}
