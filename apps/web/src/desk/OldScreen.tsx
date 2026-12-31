import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { boxText } from './crossing';
import { drawPicture, type Crop } from './letters';
import type { BoxAt, OldPicture } from './types';
import './old-screen.css';

const WHOLE: Crop = { row: 0, col: 0, rows: 25, cols: 80 };
/** One letter is 8 units wide and 16 high, on every layout. */
export const CELL = 8;

interface Props {
  picture?: OldPicture;
  crop?: Crop;
  /** The box that is being typed now. It gets a frame around it, never a new colour. */
  box?: BoxAt;
  boxName?: string;
  /** Whole times bigger, for very large windows. */
  zoom?: number;
  /** Milliseconds without a word from the machine. The last picture goes dim and says its age. */
  silentFor?: number;
  dark?: boolean;
  /** Shown on the glass in place of the picture, for example while the computer starts. */
  children?: ReactNode;
}

export function OldScreen({ picture, crop = WHOLE, box, boxName, zoom = 1, silentFor, dark, children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { row, col, rows, cols } = crop;

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || !picture) return;
    const draw = () => {
      const cell = Math.round(CELL * zoom * devicePixelRatio);
      el.width = cols * cell;
      el.height = rows * cell * 2;
      drawPicture(ctx, picture, { row, col, rows, cols }, cell);
    };
    draw();
    // Browser zoom changes the pixel ratio, so the letters need another bitmap.
    const ratio = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    ratio.addEventListener?.('change', draw);
    return () => ratio.removeEventListener?.('change', draw);
  }, [picture, row, col, rows, cols, zoom]);

  const place = (r: number, c: number, length: number): CSSProperties => ({
    left: (c - col) * CELL * zoom, top: (r - row) * CELL * 2 * zoom, width: length * CELL * zoom, height: CELL * 2 * zoom,
  });
  const inside = (r: number, c: number) => r >= row && r < row + rows && c >= col && c < col + cols;
  const showPicture = picture && !dark && !children;
  const cursor = picture?.cursor;

  return (
    <div className="old" data-silent={silentFor !== undefined || undefined} style={{ width: cols * CELL * zoom, height: rows * CELL * 2 * zoom }}>
      {picture && <canvas ref={canvas} hidden={!showPicture} aria-hidden="true" />}
      {showPicture && cursor && inside(...cursor) && <i className="old-cursor" style={place(cursor[0], cursor[1], 1)} />}
      {showPicture && box && inside(box[0], box[1]) && (
        <i className="old-box" data-link="old" style={place(box[0], box[1], Math.min(box[2], col + cols - box[1]))} />
      )}
      {showPicture && box && <span className="sr-only" aria-live="off">{`${boxName ?? 'Box'}: ${boxText(picture, box).trim()}`}</span>}
      {children}
      {silentFor !== undefined && showPicture && <p className="old-silent">No word for {Math.round(silentFor / 1000)} seconds</p>}
    </div>
  );
}
