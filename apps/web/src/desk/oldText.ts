// Words read from the old screen itself, in the letter table that the machine names. Nothing is timed or guessed.
import { letterTable } from '../look/crt/letters';
import type { BoxAt, OldPicture } from './types';

export const letterOf = (table: string, byte: number): string => letterTable(table).letters[byte] ?? ' ';

export function boxText(picture: OldPicture, [row, col, length]: BoxAt): string {
  let out = '';
  for (let c = col; c < col + length; c++) out += letterOf(picture.table, picture.cells[row * picture.cols + c] ?? 32);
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
