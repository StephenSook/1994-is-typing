// Cells to pixels, one to one. No canvas here, so a test can compare every pixel with the font.
import type { Atlas } from './atlas.ts';
import type { Fit } from './fit.ts';
import { LETTERS, type LetterTable } from './letters.ts';
import type { ScreenState } from './state.ts';

/** The 16 colours of a VGA card. The program's own: no theme changes them. */
export const COLOURS = ['#000000', '#0000aa', '#00aa00', '#00aaaa', '#aa0000', '#aa00aa', '#aa5500', '#aaaaaa', '#555555', '#5555ff', '#55ff55', '#55ffff', '#ff5555', '#ff55ff', '#ffff55', '#ffffff'];
const RGB = COLOURS.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number]);
/** as one number in the byte order of a canvas */
const PACKED = Uint32Array.from(RGB, ([r, g, b]) => (0xff000000 | (b << 16) | (g << 8) | r) >>> 0);

/** Bit 8 of a colour byte makes the letter blink, as every PC does until a program turns that off. */
const BLINK = 0x80;

export interface Painted { top: number; bottom: number; cells: number }
export interface Corner { col: number; row: number }

type Edge = 'empty' | 'stretch' | 'pattern';
/** What fills the free pixels of a cell that is wider than its letter: frame lines run on, shades repeat. */
function edgeOf(picture: number): Edge {
  const c = LETTERS.letters.codePointAt(picture - 1) ?? 0;
  if (c >= 0x2591 && c <= 0x2593) return 'pattern';
  return c >= 0x2500 && c <= 0x259f ? 'stretch' : 'empty';
}

export class Painter {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint32Array;
  readonly bytes: Uint8ClampedArray<ArrayBuffer>;
  private readonly seen: Uint32Array;
  private readonly masks = new Map<number, Uint8Array>();

  constructor(private readonly atlas: Atlas, private readonly fit: Fit, readonly cols: number, readonly rows: number) {
    this.width = cols * fit.w;
    this.height = rows * fit.h;
    const buffer = new ArrayBuffer(this.width * this.height * 4);
    this.pixels = new Uint32Array(buffer);
    this.bytes = new Uint8ClampedArray(buffer);
    this.seen = new Uint32Array(cols * rows).fill(0xffffffff);
  }

  /** Draws the cells that differ from last time and returns the rows of pixels they are in, or null. */
  paint(s: ScreenState, table: LetterTable, corner: Corner, cursorOn: boolean, blinkOn: boolean): Painted | null {
    let first = -1, last = -1, cells = 0;
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const y = row + corner.row, x = col + corner.col;
        const at = y * s.cols + x;
        const inside = y < s.rows && x < s.cols;
        const colour = inside ? s.colours[at]! : 0;
        const picture = !inside || (colour & BLINK && !blinkOn) ? table.glyphs[32]! : table.glyphs[s.cells[at]!]!;
        const cursor = cursorOn && s.cursor[0] === y && s.cursor[1] === x ? 1 : 0;
        const key = picture | ((colour & 0x7f) << 16) | (cursor << 24);
        const place = row * this.cols + col;
        if (this.seen[place] === key) continue;
        this.seen[place] = key;
        this.cell(col, row, picture, PACKED[colour & 15]!, PACKED[(colour >> 4) & 7]!, cursor === 1);
        cells++;
        if (first < 0) first = row;
        last = row;
      }
    }
    return cells === 0 ? null : { top: first * this.fit.h, bottom: (last + 1) * this.fit.h, cells };
  }

  private cell(col: number, row: number, picture: number, front: number, back: number, cursor: boolean): void {
    const { w, h } = this.fit;
    const mask = this.mask(picture);
    let to = row * h * this.width + col * w;
    // the two low lines of 16, the shape a PC starts with
    const from = cursor ? Math.floor((h * 13) / 16) : h, until = Math.floor((h * 15) / 16);
    for (let y = 0, at = 0; y < h; y++, to += this.width) {
      const bar = y >= from && y < until;
      for (let x = 0; x < w; x++, at++) this.pixels[to + x] = bar || mask[at] === 1 ? front : back;
    }
  }

  /** A letter as display pixels of one whole cell. Made once per letter. */
  private mask(picture: number): Uint8Array {
    let out = this.masks.get(picture);
    if (out) return out;
    const { w, h, left, top, times } = this.fit;
    const dots = this.atlas.dots(picture);
    const edge = edgeOf(picture);
    out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let dx = Math.floor((x - left) / times), dy = Math.floor((y - top) / times);
        const outside = dx < 0 || dy < 0 || dx >= this.atlas.w || dy >= this.atlas.h;
        if (outside && edge === 'empty') continue;
        if (edge === 'pattern') { dx = wrap(dx, this.atlas.w); dy = wrap(dy, this.atlas.h); }
        else { dx = clamp(dx, this.atlas.w); dy = clamp(dy, this.atlas.h); }
        out[y * w + x] = dots[dy * this.atlas.w + dx]!;
      }
    }
    this.masks.set(picture, out);
    return out;
  }
}

const wrap = (v: number, n: number) => ((v % n) + n) % n;
const clamp = (v: number, n: number) => Math.min(n - 1, Math.max(0, v));

/** The light the screen throws on the desk: the mean of all its pixels, counted from the cells. Red, green, blue, 0 to 255. */
export function averageColour(s: ScreenState, table: LetterTable, atlas: Atlas): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  const inks = new Map<number, number>();
  for (let i = 0; i < s.cells.length; i++) {
    const picture = table.glyphs[s.cells[i]!]!;
    let ink = inks.get(picture);
    if (ink === undefined) inks.set(picture, (ink = atlas.ink(picture) / (atlas.w * atlas.h)));
    const front = RGB[s.colours[i]! & 15]!, back = RGB[(s.colours[i]! >> 4) & 7]!;
    for (const k of [0, 1, 2] as const) sum[k] += front[k] * ink + back[k] * (1 - ink);
  }
  return sum.map((v) => v / s.cells.length) as [number, number, number];
}
