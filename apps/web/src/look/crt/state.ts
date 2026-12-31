// The picture of the old screen, kept from the machine's own messages.
import type { LiveEvent } from '@1994/contract';

export type ScreenEvent = Extract<LiveEvent, { t: 'screen' }>;

export interface ScreenState {
  rows: number;
  cols: number;
  /** one letter byte and one colour byte for each cell */
  cells: Uint8Array;
  colours: Uint8Array;
  cursor: readonly [number, number];
  table: string;
  frame: number;
}

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** The next picture. A change that does not build on the picture we hold asks for a whole one. */
export function applyScreen(old: ScreenState | null, e: ScreenEvent): ScreenState | 'need_full_screen' {
  if (e.full) return { rows: e.rows, cols: e.cols, cells: bytes(e.cells), colours: bytes(e.colours), cursor: e.cursor, table: e.table, frame: e.frame };
  if (!old || old.frame !== e.baseFrame || e.changed.some((c) => c.row >= old.rows)) return 'need_full_screen';
  const next = { ...old, cells: old.cells.slice(), colours: old.colours.slice(), cursor: e.cursor, frame: e.frame };
  for (const c of e.changed) {
    next.cells.set(bytes(c.cells), c.row * old.cols);
    next.colours.set(bytes(c.colours), c.row * old.cols);
  }
  return next;
}

/** The bytes that were just typed: the cells the cursor stepped over. For one key click per real letter.
 *  A whole new picture, or a cursor that jumps with no letter under it, gives none. */
export function typedBytes(before: ScreenState | null, after: ScreenState): number[] {
  if (!before || before.rows !== after.rows) return [];
  const [row, col] = before.cursor;
  const [newRow, newCol] = after.cursor;
  if (row >= after.rows || col >= after.cols) return [];
  const from = row * after.cols + col;
  if (newRow === row && newCol > col && newCol - col <= 8) return [...after.cells.subarray(from, from + newCol - col)];
  // the last letter of a full box: the cursor is already in the next one
  const moved = newRow !== row || newCol !== col;
  return moved && after.cells[from] !== before.cells[from] && changedCells(before, after) <= 2 ? [after.cells[from]!] : [];
}

function changedCells(a: ScreenState, b: ScreenState): number {
  let n = 0;
  for (let i = 0; i < b.cells.length; i++) if (a.cells[i] !== b.cells[i]) n++;
  return n;
}
