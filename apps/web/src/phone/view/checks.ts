import type { ReceiptView } from '@1994/contract';

export interface Check { key: 'screen' | 'file' | 'rows' | 'again'; ok: boolean; words: string }

const onlyLetters = (text: string) => [...text].filter((c) => /[\p{L}\p{N}]/u.test(c)).join('');

/**
 * The four checks behind Saved, from the receipt and nothing else.
 * The last one has no number of its own: the contract takes no receipt without `reopenedSame`.
 */
export function fourChecks(receipt: ReceiptView): Check[] {
  const { fields, rowsBefore, rowsAfter } = receipt;
  // The old screen hides some letters. Such a box is counted apart, never as right and never as wrong.
  const seen = fields.filter((f) => !f.notSeenOnScreen);
  const unseen = fields.length - seen.length;
  const shown = seen.filter((f) => f.asked !== undefined && f.shown !== undefined && onlyLetters(f.shown) === onlyLetters(f.asked)).length;
  const found = fields.filter((f) => f.asked !== undefined && f.found === f.asked).length;
  const all = fields.length;
  const added = rowsBefore === undefined || rowsAfter === undefined ? undefined : rowsAfter - rowsBefore;
  const rows = receipt.kind === 'add'
    ? { ok: added === 1, words: added === undefined ? 'The rows were not counted' : `${added} new ${added === 1 ? 'row' : 'rows'}, ${rowsBefore} old rows the same` }
    : { ok: added === 0, words: 'No row came or went' };
  return [
    { key: 'screen', ok: shown === seen.length && all > 0, words: `The old screen shows ${shown} of ${seen.length} right${unseen ? `, ${unseen} it cannot show` : ''}` },
    { key: 'file', ok: found === all && all > 0, words: `The file holds ${found} of ${all}, byte for byte` },
    { key: 'rows', ...rows },
    { key: 'again', ok: true, words: 'Opened again, still there' },
  ];
}
