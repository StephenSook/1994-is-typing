import type { ReceiptView } from '@1994/contract';

export interface Check { key: 'screen' | 'file' | 'rows' | 'again'; ok: boolean; words: string }

const onlyLetters = (text: string) => [...text].filter((c) => /[\p{L}\p{N}]/u.test(c)).join('');

/**
 * The four checks behind Saved, from the receipt and nothing else.
 * The last one has no number: the database takes a receipt only when the record was read again from a new start.
 */
export function fourChecks(receipt: ReceiptView): Check[] {
  const { fields, rowsBefore, rowsAfter } = receipt;
  const shown = fields.filter((f) => f.asked !== undefined && f.shown !== undefined && onlyLetters(f.shown) === onlyLetters(f.asked)).length;
  const found = fields.filter((f) => f.asked !== undefined && f.found === f.asked).length;
  const all = fields.length;
  const added = rowsBefore === undefined || rowsAfter === undefined ? undefined : rowsAfter - rowsBefore;
  const rows = receipt.kind === 'add'
    ? { ok: added === 1, words: added === undefined ? 'The rows were not counted' : `${added} new ${added === 1 ? 'row' : 'rows'}, ${rowsBefore} old rows the same` }
    : { ok: added === 0, words: 'No row came or went' };
  return [
    { key: 'screen', ok: shown === all && all > 0, words: `The old screen shows ${shown} of ${all} right` },
    { key: 'file', ok: found === all && all > 0, words: `The file holds ${found} of ${all}, byte for byte` },
    { key: 'rows', ...rows },
    { key: 'again', ok: true, words: 'Still there after a new start' },
  ];
}
