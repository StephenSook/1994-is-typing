// The old program's letters, drawn from the Spleen bitmaps.
// A plain stand-in until look/crt brings the final renderer. One letter table only.
import sheet from './spleen-cp860.json';
import type { OldPicture } from './types';

/** The 16 colours of a VGA text screen, exactly. The program's own colours are never changed. */
export const VGA = [
  '#000000', '#0000aa', '#00aa00', '#00aaaa', '#aa0000', '#aa00aa', '#aa5500', '#aaaaaa',
  '#555555', '#5555ff', '#55ff55', '#55ffff', '#ff5555', '#ff55ff', '#ffff55', '#ffffff',
] as const;

const CHARS = [...sheet.chars];
const SIZES = { 8: '8x16', 12: '12x24', 16: '16x32' } as const;
type Width = keyof typeof SIZES;

const bits = new Map<Width, Uint8Array>();
const atlases = new Map<string, HTMLCanvasElement>();

export const letterOf = (byte: number): string => CHARS[byte] ?? ' ';

/** The byte that draws this letter, or that of a space when the table has none. */
export function byteOf(letter: string): number {
  const at = CHARS.indexOf(letter);
  return at < 0 ? 32 : at;
}

export const hasLetter = (letter: string) => CHARS.includes(letter);

/** Picks the bitmap that needs the least stretching: [bitmap width, whole number to repeat each pixel]. */
export function fit(cellPx: number): [Width, number] {
  for (const width of [16, 12, 8] as const) if (cellPx % width === 0) return [width, cellPx / width];
  return cellPx >= 16 ? [16, cellPx / 16] : cellPx >= 12 ? [12, cellPx / 12] : [8, cellPx / 8];
}

function bitmap(width: Width) {
  let data = bits.get(width);
  if (!data) bits.set(width, (data = Uint8Array.from(atob(sheet[SIZES[width]]), (c) => c.charCodeAt(0))));
  return data;
}

/** All 256 letters in one colour, 32 to a line. */
function atlas(width: Width, colour: string) {
  const name = `${width}${colour}`;
  const old = atlases.get(name);
  if (old) return old;
  const height = width * 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * 32;
  canvas.height = height * 8;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = colour;
    const data = bitmap(width);
    const perRow = Math.ceil(width / 8);
    for (let code = 0; code < 256; code++) {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const byte = data[code * height * perRow + y * perRow + (x >> 3)]!;
          if (byte & (0x80 >> (x & 7))) ctx.fillRect((code % 32) * width + x, (code >> 5) * height + y, 1, 1);
        }
      }
    }
  }
  atlases.set(name, canvas);
  return canvas;
}

function put(ctx: CanvasRenderingContext2D, byte: number, x: number, y: number, cellPx: number, colour: string) {
  const [width] = fit(cellPx);
  ctx.drawImage(atlas(width, colour), (byte % 32) * width, (byte >> 5) * width * 2, width, width * 2, x, y, cellPx, cellPx * 2);
}

/** A window on the old screen. The whole screen is { row: 0, col: 0, rows: 25, cols: 80 }. */
export interface Crop { row: number; col: number; rows: number; cols: number }

export function drawPicture(ctx: CanvasRenderingContext2D, picture: OldPicture, crop: Crop, cellPx: number) {
  ctx.imageSmoothingEnabled = false;
  for (let r = 0; r < crop.rows; r++) {
    for (let c = 0; c < crop.cols; c++) {
      const at = (crop.row + r) * picture.cols + crop.col + c;
      const colour = picture.colours[at] ?? 0;
      ctx.fillStyle = VGA[(colour >> 4) & 7]!;
      ctx.fillRect(c * cellPx, r * cellPx * 2, cellPx, cellPx * 2);
      const byte = picture.cells[at] ?? 32;
      if (byte !== 32 && byte !== 0) put(ctx, byte, c * cellPx, r * cellPx * 2, cellPx, VGA[colour & 15]!);
    }
  }
}

export function drawText(ctx: CanvasRenderingContext2D, text: string, cellPx: number, colour: string) {
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  [...text].forEach((letter, i) => put(ctx, byteOf(letter), i * cellPx, 0, cellPx, colour));
}
