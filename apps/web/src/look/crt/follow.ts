// Which part of the old screen a narrow phone shows. It moves in whole letters, and only when it must.
import type { LetterTable } from './letters.ts';
import type { Corner } from './paint.ts';
import type { ScreenState } from './state.ts';

/** Where the machine is typing, from the form's own map (BoxRule.at). */
export interface Box { row: number; col: number; length: number }

export const columnsThatFit = (width: number, letter: number, all = 80): number => Math.max(1, Math.min(all, Math.floor(width / letter + 0.001)));

const isFrame = (c: string | undefined) => c !== undefined && c >= '\u2500' && c <= '\u259f';

/** The first column of the words before a box: back to a frame line or three free places. */
function labelStart(s: ScreenState, table: LetterTable, row: number, col: number): number {
  let start = col, free = 0;
  for (let x = col - 1; x >= 0 && free < 3; x--) {
    const c = table.letters[s.cells[row * s.cols + x]!];
    if (isFrame(c)) return Math.max(0, start - 1); // the frame line shows where the form begins
    if (c === ' ' || c === undefined) free++;
    else { free = 0; start = x; }
  }
  return start;
}

/** now = what the phone shows, or null the first time. */
export function follow(s: ScreenState, table: LetterTable, view: { cols: number; rows: number }, now: Corner | null, box: Box | null): Corner {
  const lastCol = Math.max(0, s.cols - view.cols), lastRow = Math.max(0, s.rows - view.rows);
  const [cursorRow, cursorCol] = s.cursor;
  const target = box ?? { row: Math.min(cursorRow, s.rows - 1), col: Math.min(cursorCol, s.cols - 1), length: 1 };
  const start = labelStart(s, table, target.row, target.col);
  const end = Math.min(s.cols, target.col + target.length);

  let col = now?.col ?? Infinity;
  if (end - start <= view.cols) {
    if (start < col || end > col + view.cols) col = start;
  } else {
    // too wide for the phone: begin at the label, then keep the cursor two letters from the edge
    const at = cursorRow === target.row && cursorCol >= target.col && cursorCol <= end ? cursorCol : target.col;
    col = at + 3 <= start + view.cols ? start : at + 3 - view.cols;
  }

  const margin = Math.min(2, Math.floor((view.rows - 1) / 2));
  let row = now?.row ?? Infinity;
  // a third from the top, because a form is filled downwards
  if (target.row < row + margin || target.row > row + view.rows - 1 - margin) row = target.row - Math.floor(view.rows / 3);
  return { col: Math.min(lastCol, Math.max(0, col)), row: Math.min(lastRow, Math.max(0, row)) };
}
