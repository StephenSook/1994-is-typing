// The rules of the form on the phone: what is checked, what goes out, and what a record looks like when it is opened.
import type { Field, Form, RecordRow, Vals } from '@1994/contract';
import { check, type Checked, type Reader } from '../phone/rules';
import type { Mine } from '../session';
import { inOrder, orderOf } from './dates';

export interface Draft extends Pick<Mine, 'kin' | 'heirs' | 'orders'> {
  values: Vals;
  /** The record that is being changed. Without it the entry is a new one. */
  row?: Pick<RecordRow, 'key' | 'rowVersion' | 'hash' | 'values'>;
  /** The shop where that record was read. */
  shopId?: string;
  /** Written for the practice book. Nothing of it goes to a shop before the person says so. */
  practice?: boolean;
  /** The last version that was proven to be that same record. Without it the one that was opened. */
  seen?: Pick<RecordRow, 'rowVersion' | 'hash'>;
  /** What the shop has under this number now, when nothing proves that it is still that record. Then nothing goes before it is opened again. */
  newer?: RecordRow;
  /** The entry of an ended shop that these words were taken from. It goes away when they are kept again, and not before. */
  from?: string;
  /** The form was emptied, and what stands in it now was typed after that. */
  cleared?: boolean;
  /** The version of the book at which that record was last looked at. */
  at?: number;
  /** Boxes of that record that somebody else changed too, while they were written here. */
  clash?: readonly string[];
  /** Boxes that were filled from a message and need a look. */
  unsure: readonly string[];
}
export const EMPTY: Draft = { values: {}, unsure: [] };

export const isEmpty = (draft: Draft) => !draft.row && !Object.values(draft.values).some(Boolean);

/** The boxes this draft sends. Of an old record only the changed ones go, so nothing else in it can be touched. */
export const sends = (draft: Draft, fields: readonly Field[], reader: Reader): readonly Field[] => fields.filter((f) => {
  if (!draft.row) return true;
  const [text, old] = [draft.values[f.key] ?? '', draft.row.values[f.key] ?? ''];
  // The file has a day in the order of the old program, also when it stands here in another one.
  return text !== old && (f.kind !== 'date' || inOrder(text, orderOf(draft, f, reader), f.box.date?.order ?? 'dmy') !== old);
});

export function checkAll(draft: Draft, form: Pick<Form, 'text'>, fields: readonly Field[], reader: Reader): Readonly<Record<string, Checked>> {
  return Object.fromEntries(sends(draft, fields, reader).map((f) => [f.key, check(f, form.text, draft.values[f.key] ?? '', f.kind === 'date' ? { ...reader, order: orderOf(draft, f, reader) } : reader)]));
}

/** An entry ready to go, or the first box that needs the person. "same" = nothing to change in the record. */
export function ready(draft: Draft, form: Form, fields: readonly Field[], checks: Readonly<Record<string, Checked>>, id: string, reader: Reader, fixed: Vals = {}): { entry: Mine } | { fix: string } | { same: true } {
  const bad = fields.find((f) => checks[f.key]?.problems.length);
  if (bad) return { fix: bad.key };
  const values: Vals = {};
  // What nobody is asked for goes only into a new record.
  const send: Vals = draft.row ? {} : { ...fixed };
  const orders: NonNullable<Mine['orders']> = {};
  for (const f of sends(draft, fields, reader)) {
    const raw = draft.values[f.key] ?? '';
    // An emptied box of an old record is a change too. An empty box of a new one is nothing.
    if (!raw.trim() && !draft.row) continue;
    values[f.key] = raw;
    if (f.kind === 'date' && raw) orders[f.key] = orderOf(draft, f, reader);
    send[f.key] = checks[f.key]!.send ?? '';
  }
  if (draft.row && !Object.keys(send).length) return { same: true };
  const { row } = draft;
  return {
    entry: {
      id, kind: row ? 'edit' : 'add', formId: form.id, formVersion: form.version, values, send,
      ...(Object.keys(orders).length > 0 && { orders }),
      ...(draft.shopId && { shopId: draft.shopId }),
      ...(row && { row: { key: row.key, rowVersion: row.rowVersion, seenHash: row.hash }, was: row.values }),
    },
  };
}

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
