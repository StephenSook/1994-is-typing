// What the page may say of an entry that the machine calls saved. This part is in the first files. The rule that looks into the receipt is in
// match.ts: it comes with store.ts, and no entry reaches the page without that one.
import type { Form, JobInSnapshot, Mode, ReceiptView } from '@1994/contract';
import type { Mine } from '../session';
import type { Page } from './page';

/** What the form says about a receipt: its boxes, the file that a save writes, and where the key of the record stands. */
export type Told = Pick<Form, 'fields' | 'file' | 'rowKey'>;
/** The whole entry that this phone sent. `of` and `goneRow` only for one that takes another back. */
export type Sent = Pick<Mine, 'kind' | 'send' | 'of' | 'goneRow'> & { row?: Pick<NonNullable<Mine['row']>, 'key'> };
/** match.ts puts its rule in here: does the receipt agree with itself, and is it the one of this entry? */
export const judge: { fits?: (receipt: ReceiptView, sent?: Sent, form?: Told) => boolean } = {};

/** Undefined when nobody counted. */
export const newRows = ({ rowsBefore, rowsAfter }: ReceiptView) => (rowsBefore === undefined || rowsAfter === undefined ? undefined : rowsAfter - rowsBefore);

/** What this phone wrote down about the entry with this number. Nothing: it is not from this phone. */
export type Behind = (id: string) => (Sent & { /** The shop said later that it has no such number. */ gone?: boolean; /** It was proven before. */ proven?: number }) | undefined;
/** Where a receipt is read, and the entry it has to be about. */
export interface Reading { page: Page; mode?: Mode; behind?: Behind; form?: Told }

/**
 * What may be said of an entry that the machine calls saved. Everything on the page asks this one rule, so no part of it says more
 * than another: 'unsure' when the receipt speaks against it, and nothing while the receipt is not there, belongs to something else,
 * or what the page knows of the shop can be wrong. A connection that is gone makes nothing wrong.
 */
export function proofOf({ id, kind, receipt, stateVersion }: JobInSnapshot, { page, mode, behind, form }: Reading): ReceiptView | 'unsure' | undefined {
  // An older word about this entry proves nothing any more.
  if (Math.max(page.jobs.get(id)?.stateVersion ?? 0, page.omitted.get(id) ?? 0) > stateVersion) return undefined;
  if ((page.needSnapshot && !page.away) || receipt?.jobId !== id || receipt.kind !== kind || receipt.place !== mode || receipt.rev > page.headRev) return undefined;
  const sent = behind?.(id);
  // Without the rule nobody has looked at the receipt, so nothing may be said.
  return judge.fits && (!sent?.gone && judge.fits(receipt, sent, form) ? receipt : 'unsure');
}
