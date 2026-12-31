// Which letter size goes with which display. A letter is never stretched: its cell takes whole display
// pixels, and a letter smaller than the cell stands in the middle of it.

export type FontSize = '8x16' | '12x24' | '16x32';
const FONTS: [FontSize, number][] = [['8x16', 8], ['12x24', 12], ['16x32', 16]];

export interface Fit {
  font: FontSize;
  /** each dot of the letter covers times x times display pixels */
  times: number;
  /** the cell in display pixels */
  w: number;
  h: number;
  /** free display pixels left of and above the letter */
  left: number;
  top: number;
  /** the cell in screen units (CSS pixels) */
  cssWidth: number;
  cssHeight: number;
}

/** zoom 1 = letters 8 units wide, zoom 2 = 16. A strange pixel ratio rounds up, so a letter is never narrower than that.
 *  heavy: the 8x16 letters with bigger dots, as thick as on the first monitors, where the display has room for them. */
export function fitCell(ratio: number, zoom: number, heavy = false): Fit {
  const w = Math.max(8, Math.ceil(8 * zoom * ratio - 0.001));
  let best: { font: FontSize; size: number; times: number } = { font: '8x16', size: 8, times: 1 };
  for (const [font, size] of FONTS) {
    const times = Math.floor(w / size);
    // the same width from a finer font wins
    if (times > 0 && size * times >= best.size * best.times) best = { font, size, times };
  }
  if (heavy && w >= 16) best = { font: '8x16', size: 8, times: Math.floor(w / 8) };
  const used = best.size * best.times;
  return { font: best.font, times: best.times, w, h: 2 * w, left: (w - used) >> 1, top: w - used, cssWidth: w / ratio, cssHeight: (2 * w) / ratio };
}
