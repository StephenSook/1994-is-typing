// The text for a helper: what the old screen showed, the state and the last step. Boxes that this person may not see are covered.
import type { Field } from '@1994/contract';
import type { OldPicture } from '../desk/types';
import { screenText } from '../look/crt/twin';
import type { Shot, Tape } from './tape';

const plain = (text: string) => text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Is this the form itself? At least half of its own labels stand in front of their boxes. Only then we know where a hidden box is. */
export function isForm(screen: OldPicture, fields: readonly Field[]): boolean {
  const rows = screenText(screen);
  const right = fields.filter(({ oldLabel, box: { at: [row, col] } }) => plain(oldLabel) && plain(rows[row]?.slice(0, col) ?? '').includes(plain(oldLabel)));
  return fields.length > 0 && right.length * 2 >= fields.length;
}

/** The old screen as lines of text. A hidden box is covered over its whole width, so not even its length is told. */
export function coveredText(screen: OldPicture, hidden: readonly Field[]): string {
  const cells = screen.cells.slice();
  for (const { box: { at: [row, col, length] } } of hidden) for (let c = col; c < Math.min(col + length, screen.cols); c++) cells[row * screen.cols + c] = 42;
  const rows = screenText({ ...screen, cells });
  const full = rows.filter(Boolean);
  const edge = Math.min(...full.map((r) => r.search(/\S/)));
  const [first, last] = [rows.findIndex(Boolean), rows.findLastIndex(Boolean)];
  return full.length ? rows.slice(first, last + 1).map((r) => r.slice(edge)).join('\n') : '';
}

/** The last picture of the form in this job. Another screen, such as a list, can show a hidden value in a place we do not know, so it is never sent. */
export const lastForm = (tape: Tape | undefined, fields: readonly Field[]): Shot | undefined => tape?.shots.findLast((s) => isForm(s.screen, fields));

/** The last box that this person may see, and whether a hidden one was typed after it. */
export function lastBoxOf(tape: Tape | undefined, seen: readonly Field[]): { box?: Field; hiddenAfter: boolean } {
  const typed = tape?.shots.flatMap((s) => s.box ?? []) ?? [];
  const box = seen.find((f) => f.key === typed.findLast((key) => seen.some((one) => one.key === key)));
  return { box, hiddenAfter: !!box && typed.at(-1) !== box.key };
}
