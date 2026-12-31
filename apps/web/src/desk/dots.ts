// The line between the old box and the same field on the phone.
// It starts as square dots, one per empty cell of the old screen, and ends as one smooth line.
import type { BoxAt, Crop, OldPicture } from './types';

export interface Dot { x: number; y: number; round: number }
export interface Rect { left: number; top: number; right: number; bottom: number }

const blank = (byte: number | undefined) => byte === 32 || byte === 0;
/** The lines and shades that old programs draw frames with. A dot may stand next to one, never on it. */
const drawn = (byte: number | undefined) => byte !== undefined && byte >= 176 && byte <= 223;

/** Columns of the box's row where a dot covers no letter: from the box to the edge of the picture. The space between two words is not free. */
export function freeCells(picture: OldPicture, [row, col, length]: BoxAt, crop: Crop, side: 'right' | 'left', boxRow = row): number[] {
  const byte = (c: number) => (c < 0 || c >= picture.cols ? undefined : picture.cells[row * picture.cols + c]);
  const quiet = (c: number) => (c >= col && c < col + length) || byte(c) === undefined || blank(byte(c)) || drawn(byte(c));
  // Another box on the same row is not free either, when the program shows its boxes in a colour of their own.
  const paper = (r: number, c: number) => (picture.colours[r * picture.cols + c]! >> 4) & 7;
  const boxPaper = paper(boxRow, col);
  const other = (c: number) => boxPaper !== paper(row, picture.cols - 1) && paper(row, c) === boxPaper;
  const free = (c: number) => blank(byte(c)) && quiet(c - 1) && quiet(c + 1) && !other(c);
  const out: number[] = [];
  if (side === 'right') { for (let c = col + length; c < crop.col + crop.cols; c++) if (free(c)) out.push(c); }
  else for (let c = col - 1; c >= crop.col; c--) if (free(c)) out.push(c);
  return out;
}

/** The cells the line takes to the left edge, for a page that is read from right to left. The words of the box stand there, so it only uses the free ones. */
export const wayBack = (picture: OldPicture, box: BoxAt, crop: Crop): [number, number][] => freeCells(picture, box, crop, 'left').map((c) => [box[0], c]);

/** The cells the line takes to the right edge. It uses the box's own row when nothing stands beside the box, or else the nearest quiet row, so it never seems to start at another box. */
export function wayOut(picture: OldPicture, box: BoxAt, crop: Crop): [number, number][] {
  const [row, col, length] = box;
  const last = col + length - 1;
  const at = (r: number, c: number) => picture.cells[r * picture.cols + c];
  const along = (r: number): BoxAt => (r === row ? box : [r, last, 0]);
  const inTheWay = (r: number) => {
    let n = 0;
    for (let c = r === row ? last + 1 : last; c < crop.col + crop.cols; c++) if (!blank(at(r, c)) && !drawn(at(r, c))) n++;
    return n;
  };
  const own = (r: number) => freeCells(picture, along(r), crop, 'right', row).map((c): [number, number] => [r, c]);
  if (!inTheWay(row)) return own(row);
  const near = [row + 1, row - 1, row + 2, row - 2].find((r) => r >= crop.row && r < crop.row + crop.rows && !inTheWay(r) && (Math.abs(r - row) === 1 || blank(at((r + row) / 2, last))));
  if (near === undefined) return own(row);
  return [...(Math.abs(near - row) === 2 ? [[(near + row) / 2, last] as [number, number]] : []), ...own(near)];
}

/** Rows under the box where a dot in this column covers no letter. */
export function freeBelow(picture: OldPicture, [row]: BoxAt, col: number, crop: Crop): number[] {
  const out: number[] = [];
  for (let r = row + 1; r < crop.row + crop.rows; r++) {
    if (blank(picture.cells[r * picture.cols + col])) out.push(r);
  }
  return out;
}

export type Point = readonly [number, number];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A soft S from one point to another, as many small steps. */
export function bend([ax, ay]: Point, [bx, by]: Point, turn: 'across' | 'down'): Point[] {
  const pull = turn === 'across' ? Math.max(Math.min(18, bx - ax), (bx - ax) * 0.55) : Math.abs(by - ay) * 0.7;
  const [cx, cy] = turn === 'across' ? [ax + pull, ay] : [ax, ay + pull];
  const [dx, dy] = turn === 'across' ? [bx - pull, by] : [bx, by - pull];
  return Array.from({ length: 401 }, (_, i) => {
    const t = i / 400;
    const u = 1 - t;
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
    return [w[0] * ax + w[1] * cx + w[2] * dx + w[3] * bx, w[0] * ay + w[1] * cy + w[2] * dy + w[3] * by] as const;
  });
}

/** Dots along a path: far apart and square at the old end, touching and round at the new end. */
export function dotsAlong(path: readonly Point[], pitch = 8): Dot[] {
  const step = (i: number) => Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]);
  let total = 0;
  for (let i = 1; i < path.length; i++) total += step(i);
  const out: Dot[] = [];
  let gone = 0;
  let since = pitch;
  path.forEach(([x, y], i) => {
    if (i > 0) { gone += step(i); since += step(i); }
    // Quite old for the first part, quite new for the last quarter.
    const young = Math.min(1, total ? (gone / total) * 1.3 : 1) ** 1.5;
    if (since < mix(pitch, 1.2, young)) return;
    since = 0;
    const grid = mix(4, 0.01, young);
    out.push({ x: Math.round(x / grid) * grid, y: Math.round(y / grid) * grid, round: young * 2 });
  });
  return out;
}

/** Every 2 px along a straight line. */
export function straight([ax, ay]: Point, [bx, by]: Point): Point[] {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
  return Array.from({ length: n + 1 }, (_, i) => [mix(ax, bx, i / n), mix(ay, by, i / n)] as const);
}
