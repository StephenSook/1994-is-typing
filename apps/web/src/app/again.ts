// How the words of an entry come back into the form. Only what stands after the first screen does that.
import type { Mine } from '../session';
import type { Draft } from './entry';

/** The words that the person wrote. A change stays a change of the same record, and that one is read again first. */
export const draftOf = ({ values, orders, row, shopId }: Mine): Draft =>
  ({ values, orders, unsure: [], ...(row && { row: { key: row.key, rowVersion: row.rowVersion, hash: row.seenHash, values: {} }, bare: true, shopId }) });

/** Where words come from that a person takes up again. */
export type Origin = Pick<Mine, 'kin' | 'heirs'>;
export const originOf = ({ id, kin = id, heirs = [id] }: Mine): Origin => ({ kin, heirs });
