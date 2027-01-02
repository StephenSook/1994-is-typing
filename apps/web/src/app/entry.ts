// The rules of the form on the phone: what is checked, what goes out, and what a record looks like when it is opened.
import type { Field, Form, RecordRow, Vals } from '@1994/contract';
import { check, type Checked, type Reader } from '../phone/rules';
import type { Mine } from '../session';
import { inOrder, orderOf, sameDay } from './dates';

export interface Draft extends Pick<Mine, 'kin' | 'heirs' | 'orders'> {
  values: Vals;
  /** The record that is being changed. Without it the entry is a new one. */
  row?: Pick<RecordRow, 'key' | 'rowVersion' | 'hash' | 'values'>;
  /** The shop where that record was read. */
  shopId?: string;
  /** Written for the practice book. Nothing of it goes to a shop before the person says so. */
  practice?: boolean;
  /**
   * Only what the person wrote is here. What the shop has in this record is read first, and nothing goes before the person saw it.
   * `seen` = the record stood in this form before, and had to go. Another one under its number does not take its place by itself.
   */
  bare?: true | 'seen';
  /** What the shop has under this number now, when it is not what stands here. Nothing goes before the person looked at it. */
  newer?: RecordRow;
  /** The shop has no such record any more. What stands here stays to read and to copy, and only the person makes a new entry of it. */
  gone?: boolean;
  /** The entry of an ended shop that these words were taken from. It goes away when they are kept again, and not before. */
  from?: string;
  /** The form was emptied, and what stands in it now was typed after that. */
  cleared?: boolean;
  /** The version of the book at which that record was last looked at. */
  at?: number;
  /** Boxes that somebody else changed too. Both values stand there, and the person saves what they want. */
  clash?: readonly string[];
  /** Boxes that were filled from a message and need a look. */
  unsure: readonly string[];
}
export const EMPTY: Draft = { values: {}, unsure: [] };

export const isEmpty = (draft: Draft) => !draft.row && !Object.values(draft.values).some(Boolean);

/** The boxes this draft sends. Of an old record only the changed ones go, so nothing else in it can be touched. */
export const sends = (draft: Draft, fields: readonly Field[], reader: Reader): readonly Field[] => fields.filter((f) => {
  if (!draft.row) return true;
  if (draft.bare) return Object.hasOwn(draft.values, f.key);
  const [text, old] = [draft.values[f.key] ?? '', draft.row.values[f.key] ?? ''];
  // The file has a day in the order of the old program. The same numbers in another order are another day.
  return f.kind === 'date' ? !sameDay(inOrder(text, orderOf(draft, f, reader), f.box.date?.order ?? 'dmy'), old) : text !== old;
});

/** What the person wrote, without anything that the shop told. The record is read again before it goes out. */
export const onlyOwn = (draft: Draft, fields: readonly Field[], reader: Reader): Draft => (draft.row ? {
  ...draft, values: Object.fromEntries(sends(draft, fields, reader).map((f) => [f.key, draft.values[f.key] ?? ''])),
  row: { ...draft.row, values: {} }, bare: draft.bare ?? 'seen', newer: undefined, gone: undefined, clash: undefined, at: undefined,
} : draft);

export function checkAll(draft: Draft, form: Pick<Form, 'text'>, fields: readonly Field[], reader: Reader): Readonly<Record<string, Checked>> {
  return Object.fromEntries(sends(draft, fields, reader).map((f) => [f.key, check(f, form.text, draft.values[f.key] ?? '', f.kind === 'date' ? { ...reader, order: orderOf(draft, f, reader) } : reader)]));
}

/** An entry ready to go, or the first box that needs the person. "same" = nothing to change in the record. */
export function ready(draft: Draft, form: Form, fields: readonly Field[], checks: Readonly<Record<string, Checked>>, id: string, reader: Reader): { entry: Mine } | { fix: string } | { same: true } {
  const bad = fields.find((f) => checks[f.key]?.problems.length);
  if (bad) return { fix: bad.key };
  const values: Vals = {};
  const send: Vals = {};
  const orders: NonNullable<Mine['orders']> = {};
  for (const f of sends(draft, fields, reader)) {
    const raw = draft.values[f.key] ?? '';
    if (f.kind === 'date' && raw.trim()) orders[f.key] = orderOf(draft, f, reader);
    // Every box goes out, also an empty one, so that the shop knows that the person left it empty. In the list of words it is nothing.
    send[f.key] = checks[f.key]!.send ?? '';
    if (raw.trim() || draft.row) values[f.key] = raw;
  }
  if (draft.row && !Object.keys(send).length) return { same: true };
  const { row } = draft;
  return {
    entry: {
      id, kind: row ? 'edit' : 'add', formId: form.id, formVersion: form.version, values, send,
      ...(Object.keys(orders).length > 0 && { orders }),
      ...(draft.shopId && { shopId: draft.shopId }),
      ...(row && { row: { key: row.key, rowVersion: row.rowVersion, seenHash: row.hash } }),
    },
  };
}
