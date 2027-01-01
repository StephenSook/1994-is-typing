import type { Field, ReceiptView } from '@1994/contract';
import type { Said } from '../../words/use';
import { foundRight, newRows, shownRight, type Told } from '../match';

export { foundRight, type Told };

export interface Check { key: 'screen' | 'file' | 'rows'; ok: boolean; words: string }

/** The receipt with only the boxes of this form that this person may see. Everything that shows single boxes reads them from here, because a receipt can hold more. */
export const seenOf = (receipt: ReceiptView, fields: readonly Field[]): ReceiptView => ({ ...receipt, fields: receipt.fields.filter((f) => fields.some((x) => x.key === f.key && !x.hiddenFor.includes('guest'))) });

/** The screen could not show this box, and the receipt says so and shows nothing. A box that shows something else is wrong, whatever the receipt says beside it. */
const unseen = (f: ReceiptView['fields'][number]) => !!f.notSeenOnScreen && f.shown === undefined;
export const screenRight = (f: ReceiptView['fields'][number], form?: Told) => unseen(f) || shownRight(f, form);

/** Boxes that are right in the file, and on the screen where the screen can show them. */
export const boxesRight = ({ fields }: ReceiptView, form?: Told) => fields.filter((f) => foundRight(f, form) && screenRight(f, form)).length;

/**
 * The checks behind Saved, from the receipt and nothing else. A check that the receipt does not carry has no line:
 * rows that were not counted, and the reopening, which the contract gives to no page yet.
 */
export function fourChecks(receipt: ReceiptView, t: Said['t'], form?: Told): Check[] {
  const { fields, kind } = receipt;
  // The old screen hides some letters. Such a box is counted apart, never as right and never as wrong.
  const masked = fields.filter(unseen).length;
  const seen = fields.filter((f) => !unseen(f));
  const shown = seen.filter((f) => shownRight(f, form)).length;
  const found = fields.filter((f) => foundRight(f, form)).length;
  const added = kind === 'add' || kind === 'edit' ? newRows(receipt) : undefined;
  return [
    ...(seen.length || masked ? [{ key: 'screen' as const, ok: shown === seen.length, words: [t('checkScreen', { shown, total: seen.length }), masked ? t('hidden', { count: masked }) : ''].filter(Boolean).join('. ') }] : []),
    ...(fields.length ? [{ key: 'file' as const, ok: found === fields.length, words: t('checkFile', { found, total: fields.length }) }] : []),
    ...(added === undefined ? [] : [{ key: 'rows' as const, ok: added === (kind === 'add' ? 1 : 0), words: t('checkRows') }]),
  ];
}
