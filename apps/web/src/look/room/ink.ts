// The shop's handwriting. The same pen strokes as art/ink.py, so what is written while the
// page runs looks like what was painted on the things before.
import letters from './letters.json';

type Stroke = [number, number][];
const LETTERS = letters as unknown as Record<string, Stroke[]>;
const GAP = 0.22;

/** Letters we have no strokes for are written without their marks. The full word is on the button. */
export function plain(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
}

export function inkWidth(text: string, size: number): number {
  const n = [...plain(text)].length;
  return n * 0.6 * size + Math.max(0, n - 1) * GAP * size;
}

/** A steady wobble: the same word always looks the same. */
function wobble(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 2147483648 - 1;
  };
}

/** Writes on a canvas. (x, y) is the left end of the line the letters stand on. */
export function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, pen: number, shake = 0.06): void {
  c.lineWidth = pen;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const [i, ch] of [...plain(text)].entries()) {
    const w = wobble(ch.charCodeAt(0) * 31 + i + 7);
    const up = w() * shake * size * 0.5;
    for (const line of LETTERS[ch] ?? []) {
      const at = line.map(([a, b]) => [x + (a + b * 0.06) * size + w() * shake * size * 0.2, y - up - b * size + w() * shake * size * 0.2] as const);
      c.beginPath();
      c.moveTo(...at[0]!);
      for (let k = 1; k < at.length - 1; k++) {
        const [ax, ay] = at[k]!;
        const [bx, by] = at[k + 1]!;
        c.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
      }
      c.lineTo(...at[at.length - 1]!);
      c.stroke();
    }
    x += (0.6 + GAP) * size;
  }
}
