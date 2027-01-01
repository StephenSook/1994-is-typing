// A day is written in an order, and the order goes with the words. So another language shows the same day, and never makes another one of it.
import type { Field, Form, Vals } from '@1994/contract';
import { check, type Reader } from '../phone/rules';
import type { Mine } from '../session';
import type { Draft } from './entry';

type Order = NonNullable<Reader['order']>;
export type Orders = Mine['orders'];

/** The same three numbers in another order. They stay as they were typed. */
export const inOrder = (text: string, from: Order, to: Order) => {
  const parts = text.split(/[./-]/);
  return from === to || parts.length !== 3 ? text : [...to].map((k) => parts[from.indexOf(k)]).join('/');
};

/** Two texts of one day, also when one of them has no 0 in front. */
export const sameDay = (a: string, b: string) => a === b || (/\d/.test(a) && a.split(/[./-]/).map(Number).join() === b.split(/[./-]/).map(Number).join());

/** The order in which this box is written now. A day that came out of the file and was not touched is in the order of the old program. */
export const orderOf = ({ values, row, orders }: Pick<Draft, 'values' | 'row' | 'orders'>, { key, box }: Field, reader: Reader): Order =>
  orders?.[key] ?? (row && values[key] && values[key] === row.values[key] ? box.date?.order : undefined) ?? reader.order ?? 'dmy';

/** The form in the order of this reader. What is not a whole day yet keeps its letters and the order in which it was begun. */
export function readBy(draft: Draft, form: Pick<Form, 'text'>, fields: readonly Field[], reader: Reader): Draft {
  const to = reader.order ?? 'dmy';
  let next = draft;
  for (const field of fields) {
    const text = draft.values[field.key];
    const from = orderOf(draft, field, reader);
    if (field.kind !== 'date' || !text || from === to || !(draft.orders?.[field.key] || text !== draft.row?.values[field.key]) || check(field, form.text, text, { ...reader, order: from }).problems.length) continue;
    next = { ...next, values: { ...next.values, [field.key]: inOrder(text, from, to) }, orders: { ...next.orders, [field.key]: to } };
  }
  return next;
}

/** After a change of the form: each day remembers how it was written. `from` = the order of words that came all at once. */
export function withOrders(was: Draft, now: Draft, fields: readonly Field[], reader: Reader, all = false): Draft {
  const changed = fields.filter((f) => f.kind === 'date' && now.values[f.key] !== was.values[f.key]);
  if (!changed.length) return now;
  return { ...now, orders: { ...now.orders, ...Object.fromEntries(changed.map((f) => [f.key, all || !was.values[f.key] ? reader.order ?? 'dmy' : orderOf(was, f, reader)])) } };
}

/** One value of an entry as this reader writes it. */
export const shownAs = ({ values, orders }: { values: Vals; orders?: Orders }, key: string, reader: Reader) => {
  const from = orders?.[key];
  return from && reader.order ? inOrder(values[key]!, from, reader.order) : values[key]!;
};
