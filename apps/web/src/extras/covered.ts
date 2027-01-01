// The old screen without what this person may not see. Only the form itself can be covered, because only there we know where each hidden box is.
import type { Field, Form } from '@1994/contract';
import { fieldsFor } from '../app/reader';
import type { OldPicture } from '../desk/types';
import { screenText } from '../look/crt/twin';
import type { Tape } from './tape';

const STAR = 42;
const plain = (text: string) => text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');

export interface Covered { picture: OldPicture; /** No box holds anything yet. An empty number box can show a 0. */ empty: boolean }

/**
 * Gives the way to cover the pictures of one program. Undefined means that nobody can be sure, and then the picture is not kept: a list, a menu or a
 * form that is half painted can show a hidden value in a place that we do not know.
 */
export function coverFor(form: Form): (screen: OldPicture) => Covered | undefined {
  const seen = fieldsFor(form, 'guest');
  const hidden = form.fields.filter((f) => !seen.includes(f));
  return (screen) => {
    const rows = screenText(screen);
    /** The box is there when its own old label stands right before it. */
    const stands = ({ oldLabel, box: { at: [row, col, length] } }: Field) =>
      !!plain(oldLabel) && col + length <= screen.cols && plain(rows[row]?.slice(0, col) ?? '').endsWith(plain(oldLabel));
    if (!seen.length || !hidden.every(stands) || seen.filter(stands).length * 2 < seen.length) return undefined;
    const cells = screen.cells.slice();
    let { cursor } = screen;
    for (const { box: { at: [row, col, length] } } of hidden) {
      // Over its whole width, and with the cursor at its beginning. So not even its length is told.
      cells.fill(STAR, row * screen.cols + col, row * screen.cols + col + length);
      if (cursor[0] === row && cursor[1] >= col && cursor[1] <= col + length) cursor = [row, col];
    }
    const empty = seen.every(({ box: { at: [row, col, length] } }) => !/[\p{L}1-9]/u.test(rows[row]?.slice(col, col + length) ?? ''));
    return { picture: { ...screen, cells, cursor }, empty };
  };
}

/** A picture as lines of text, without the free space around it. */
export function asText(screen: OldPicture): string {
  const rows = screenText(screen);
  const full = rows.filter(Boolean);
  const edge = Math.min(...full.map((r) => r.search(/\S/)));
  const [first, last] = [rows.findIndex(Boolean), rows.findLastIndex(Boolean)];
  return full.length ? rows.slice(first, last + 1).map((r) => r.slice(edge)).join('\n') : '';
}

/** The last box that this person may see, and whether a hidden one was typed after it. */
export function lastBoxOf(tape: Tape | undefined, seen: readonly Field[]): { box?: Field; hiddenAfter: boolean } {
  const typed = tape?.shots.flatMap((s) => s.box ?? []) ?? [];
  const box = seen.find((f) => f.key === typed.findLast((key) => seen.some((one) => one.key === key)));
  return { box, hiddenAfter: !!box && typed.at(-1) !== box.key };
}
