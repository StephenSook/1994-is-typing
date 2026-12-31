// How the picture opens, closes and grows old. Plain numbers in, plain numbers out.

export interface Tube {
  /** height and width of the picture, 0 to 1 */
  open: number;
  wide: number;
  /** brightness, 1 = normal */
  beam: number;
  /** 1 = out of focus */
  blur: number;
  done: boolean;
}

/** The same times and curves as --t-screen-on and --t-screen-off. */
export const ON_MS = 380;
export const OFF_MS = 280;
const LINE = 0.004;
const WARM_MS = 1100, DOT_MS = 170, FADE_MS = 380;

export const RUNNING: Tube = { open: 1, wide: 1, beam: 1, blur: 0, done: true };
export const DARK: Tube = { open: LINE, wide: 0, beam: 0, blur: 0, done: true };

/** The curve of CSS cubic-bezier(x1, y1, x2, y2) at x. */
export function curve(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let low = 0, high = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (at(x1, x2, mid) < x) low = mid;
    else high = mid;
  }
  return at(y1, y2, (low + high) / 2);
}

export function tubeAt(way: 'on' | 'off', ms: number): Tube {
  if (way === 'on') {
    const open = LINE + (1 - LINE) * curve(0.25, 0.7, 0.25, 1, ms / ON_MS);
    const warm = curve(0.3, 0, 0.3, 1, ms / WARM_MS);
    return ms >= WARM_MS ? RUNNING : { open: Math.min(1, open), wide: 1, beam: 0.5 + 0.5 * warm, blur: 1 - warm, done: false };
  }
  const shut = curve(0.6, 0, 0.9, 0.4, ms / OFF_MS);
  const narrow = curve(0.4, 0, 0.5, 1, (ms - OFF_MS) / DOT_MS);
  const fade = curve(0.2, 0.4, 0.6, 1, (ms - OFF_MS - DOT_MS) / FADE_MS);
  if (fade >= 1) return DARK;
  return { open: 1 - (1 - LINE) * shut, wide: 1 - 0.995 * narrow, beam: (1 + 0.6 * shut) * (1 - fade), blur: 0, done: false };
}

/** Seconds since the last sign of the machine. After 2 the picture is dimmed at once, then slowly more. */
export function dimFor(age: number): number {
  return age < 2 ? 1 : 0.45 + 0.35 * Math.exp(-(age - 2) / 15);
}
