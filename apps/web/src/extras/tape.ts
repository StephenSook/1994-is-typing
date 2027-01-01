// One replay: the pictures that this page received while one entry was typed. film.ts makes it, and nothing here changes it.
import type { OldPicture } from '../desk/types';

/** The two bytes of a cell, its letter and its colour. */
const PLANES = 2;

/** One moment: what changed on the old screen, and the box that was being typed. */
export interface Shot {
  /** Milliseconds since the first picture. */
  at: number;
  /** The rows that changed, one after the other: the number of the row, its letters, its colours. */
  rows: Uint8Array;
  cursor: OldPicture['cursor'];
  box?: string;
  state: 'typing' | 'checking';
}
export interface Tape {
  jobId: string;
  /** The empty form, with the hidden boxes covered. */
  first: OldPicture;
  /** What the clock on the wall said then. */
  began: number;
  shots: readonly Shot[];
  /** How long the typing took. Only there when this page saw the beginning, the end and all between them. */
  typed?: number;
  /** False when a part of it is missing. */
  whole: boolean;
}

/** The rows of `next` that are not as they were in `before`. */
export function changedRows(before: OldPicture, next: OldPicture): Uint8Array {
  const { cols } = next;
  const one = 1 + PLANES * cols;
  const all = Array.from({ length: next.rows }, (_, row) => row).filter((row) => {
    for (let i = row * cols; i < (row + 1) * cols; i++) if (before.cells[i] !== next.cells[i] || before.colours[i] !== next.colours[i]) return true;
    return false;
  });
  const rows = new Uint8Array(all.length * one);
  all.forEach((row, n) => {
    rows[n * one] = row;
    rows.set(next.cells.subarray(row * cols, (row + 1) * cols), n * one + 1);
    rows.set(next.colours.subarray(row * cols, (row + 1) * cols), n * one + 1 + cols);
  });
  return rows;
}

/** The number of the moment that stands there after so many milliseconds. */
export function indexAt({ shots }: Tape, ms: number): number {
  let [from, to] = [0, shots.length - 1];
  while (from < to) {
    const middle = Math.ceil((from + to) / 2);
    if (shots[middle]!.at <= ms) from = middle; else to = middle - 1;
  }
  return from;
}

/** The whole picture at one moment, made again from the first one and the rows that changed. */
export function pictureAt({ first, shots }: Tape, index: number): OldPicture {
  const cells = first.cells.slice();
  const colours = first.colours.slice();
  const { cols } = first;
  for (const { rows } of shots.slice(0, index + 1)) {
    for (let i = 0; i < rows.length; i += 1 + PLANES * cols) {
      cells.set(rows.subarray(i + 1, i + 1 + cols), rows[i]! * cols);
      colours.set(rows.subarray(i + 1 + cols, i + 1 + PLANES * cols), rows[i]! * cols);
    }
  }
  return { ...first, frame: first.frame + index, cells, colours, cursor: shots[index]!.cursor };
}

export const lengthOf = ({ shots }: Tape) => shots.at(-1)!.at;

/** For people who want no motion: the end of each box, and the end of the whole. */
export const stopsOf = ({ shots }: Tape): number[] =>
  shots.flatMap((s, i) => { const next = shots[i + 1]; return !next || (s.box && next.box !== s.box) ? [s.at] : []; });
