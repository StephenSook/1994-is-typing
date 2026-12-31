// Which keys of the old keyboard went down between two pictures of the old screen.
// One key for each real letter that appeared. Never a timer.
import { letterOf } from './letters';
import type { OldPicture } from './types';

const NAMES: Record<string, string> = { ' ': 'Space', '\u00e7': 'C', '_': '-', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/', '+': '=' };

export function keyOf(letter: string): string | undefined {
  if (NAMES[letter]) return NAMES[letter];
  const plain = letter.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
  return /^[A-Z0-9\-=[\];',./\\`]$/.test(plain) ? plain : undefined;
}

/** The letters that were typed: cells passed by the cursor on its own row. */
export function lettersTyped(before: OldPicture | undefined, now: OldPicture): string {
  if (!before || before.frame === now.frame) return '';
  const [row, from] = before.cursor;
  const [rowNow, to] = now.cursor;
  // The cursor went on to the next box: the letters are the ones that are new on the row it left.
  const end = rowNow === row ? to : now.cols;
  let out = '';
  for (let c = from; c < end; c++) {
    const at = row * now.cols + c;
    const moved = rowNow === row;
    if (moved || before.cells[at] !== now.cells[at]) out += letterOf(now.cells[at] ?? 32);
  }
  return out;
}
