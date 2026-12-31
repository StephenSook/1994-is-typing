// Draws words in the letters of the old screen, for the small places outside it. Loaded when the first such word is shown.
import { loadAtlas } from '../look/crt/atlas';
import type { FontSize } from '../look/crt/fit';
import { GLYPHS } from '../look/crt/letters';

const FONTS: readonly [FontSize, number][] = [['16x32', 16], ['12x24', 12], ['8x16', 8]];

/** The letters that fill the cell best in whole dots. A dot is never stretched, a small letter stands in the middle. */
export function sizeFor(cell: number): { font: FontSize; width: number; dot: number } {
  let best = { font: '8x16' as FontSize, width: 8, dot: 1 };
  for (const [font, width] of FONTS) {
    const dot = Math.floor(cell / width);
    if (dot * width > best.dot * best.width) best = { font, width, dot };
  }
  return best;
}

export async function drawWords(canvas: HTMLCanvasElement, text: string, cell: number, colour: string, tooLate: () => boolean): Promise<void> {
  const { font, width, dot } = sizeFor(cell);
  const atlas = await loadAtlas(font);
  if (tooLate()) return;
  const letters = [...text];
  if (!letters.every((l) => GLYPHS.has(l))) throw Error('The old letters cannot write this');
  canvas.width = letters.length * cell;
  canvas.height = cell * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = colour;
  const [left, top] = [(cell - width * dot) >> 1, cell - width * dot];
  letters.forEach((letter, i) => {
    if (letter === ' ') return;
    const dots = atlas.dots(GLYPHS.get(letter) ?? 0);
    for (let y = 0; y < atlas.h; y++) for (let x = 0; x < atlas.w; x++) {
      if (dots[y * atlas.w + x]) ctx.fillRect(i * cell + left + x * dot, top + y * dot, dot, dot);
    }
  });
}
