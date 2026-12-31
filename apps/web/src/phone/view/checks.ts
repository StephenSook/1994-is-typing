import type { ReceiptView } from '@1994/contract';
import type { Said } from '../../words/use';

export interface Check { key: 'screen' | 'file' | 'rows' | 'again'; ok: boolean; words: string }
type Box = ReceiptView['fields'][number];

const onlyLetters = (text: string) => [...text].filter((c) => /[\p{L}\p{N}]/u.test(c)).join('');
/** The old screen may put a box into its own pattern. The letters and numbers must be the same ones. */
export const shownRight = ({ asked, shown }: Box) => asked !== undefined && shown !== undefined && onlyLetters(shown) === onlyLetters(asked);
export const foundRight = ({ asked, found }: Box) => asked !== undefined && found === asked;

/** Boxes that are right in the file, and on the screen where the screen can show them. */
export const boxesRight = ({ fields }: ReceiptView) => fields.filter((f) => foundRight(f) && (f.notSeenOnScreen || shownRight(f))).length;

/**
 * The four checks behind Saved, from the receipt and nothing else.
 * The last one has no number of its own: the contract takes no receipt without `reopenedSame`.
 */
export function fourChecks(receipt: ReceiptView, t: Said['t']): Check[] {
  const { fields, rowsBefore, rowsAfter } = receipt;
  // The old screen hides some letters. Such a box is counted apart, never as right and never as wrong.
  const seen = fields.filter((f) => !f.notSeenOnScreen);
  const hidden = fields.length - seen.length;
  const shown = seen.filter(shownRight).length;
  const found = fields.filter(foundRight).length;
  const all = fields.length;
  const added = rowsBefore === undefined || rowsAfter === undefined ? undefined : rowsAfter - rowsBefore;
  return [
    { key: 'screen', ok: shown === seen.length && all > 0, words: [t('checkScreen', { shown, total: seen.length }), hidden ? t('hidden', { count: hidden }) : ''].filter(Boolean).join('. ') },
    { key: 'file', ok: found === all && all > 0, words: t('checkFile', { found, total: all }) },
    { key: 'rows', ok: added === (receipt.kind === 'add' ? 1 : 0), words: added === undefined ? t('uncounted') : t('checkRows') },
    { key: 'again', ok: true, words: t('checkAgain') },
  ];
}
