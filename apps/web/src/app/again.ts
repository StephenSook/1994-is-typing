// How the words of an entry come back into the form. Only what stands after the first screen does that.
import type { Vals } from '@1994/contract';
import type { Mine } from '../session';
import type { Draft } from './entry';

/** All the words of an entry, also those of a record that the person left as they were. */
export const wordsOf = ({ was, values }: Mine): Vals => ({ ...was, ...values });

/** The form as it was before the tap. A change stays a change of the same record, at the version that was opened. */
export function draftOf(entry: Mine): Draft {
  const { row, was = {}, shopId, orders } = entry;
  return { values: wordsOf(entry), orders, unsure: [], ...(row && { row: { key: row.key, rowVersion: row.rowVersion, hash: row.seenHash, values: was }, shopId }) };
}

/** Where words come from that a person takes up again. */
export type Origin = Pick<Mine, 'kin' | 'heirs'>;
export const originOf = ({ id, kin = id, heirs = [id] }: Mine): Origin => ({ kin, heirs });
