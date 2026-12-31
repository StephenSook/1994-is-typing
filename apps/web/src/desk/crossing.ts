// The word crosses from the phone into 1994, letter by letter.
// Everything here is read from the old screen itself. Nothing is timed or guessed.
import { letterOf } from './letters';
import type { BoxAt, OldPicture } from './types';

export function boxText(picture: OldPicture, [row, col, length]: BoxAt): string {
  let out = '';
  for (let c = col; c < col + length; c++) out += letterOf(picture.cells[row * picture.cols + c] ?? 32);
  return out;
}

/** What the old program holds in this box up to its own cursor, or the whole box when the cursor has left it. */
export function typedSoFar(picture: OldPicture, box: BoxAt): string {
  const [row, col, length] = box;
  const [cursorRow, cursorCol] = picture.cursor;
  const text = boxText(picture, box);
  if (cursorRow === row && cursorCol >= col && cursorCol <= col + length) return text.slice(0, cursorCol - col);
  return text.trimEnd();
}

/** A letter without its accent and its case, so that "ã" on the phone meets "A" in 1994. */
export const plain = (letter: string) => letter.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();

const counts = (letter: string) => /[\p{L}\p{N}]/u.test(letter);

/**
 * The part of the phone's word that the old program does not have yet.
 * Marks that the old box prints by itself, such as "(" or "-", are not letters of the person's word.
 */
export function stillToCome(mine: string, typed: string): string {
  const letters = [...mine];
  let at = 0;
  for (const old of typed) {
    if (counts(old)) {
      const found = letters.findIndex((l, i) => i >= at && counts(l) && plain(l) === plain(old));
      if (found >= 0) at = found + 1;
    } else if (letters[at] !== undefined && !counts(letters[at]!)) at++;
  }
  return letters.slice(at).join('');
}
