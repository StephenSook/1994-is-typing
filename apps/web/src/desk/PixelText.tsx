import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTextScale } from './useSize';
import './pixel-text.css';

/** Scripts that the old letters cannot write: from right to left, or with letters that join. */
const JOINED = /[\u0530-\u1cff\u2c00-\uffff]|[\u{10000}-\u{10ffff}]/u;

/** Measure the space the line really got, including the effect of its neighbours.
 * Keep its preferred width even in text mode so enlarging the page can restore the dots. */
export function PixelText({ text, cell = 12, colour = '#15181a', className }: { text: string; cell?: number; colour?: string; className?: string }) {
  const line = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const width = [...text].length * cell;
  const scale = useTextScale();
  const [narrow, setNarrow] = useState(false);
  const [failed, setFailed] = useState(false);
  const joined = JOINED.test(text);
  useLayoutEffect(() => {
    if (joined || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([size]) => {
      if (size) setNarrow(size.contentRect.width < width * parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
    });
    observer.observe(line.current!);
    return () => observer.disconnect();
  }, [width, scale, joined]);
  useEffect(() => {
    if (joined) return;
    let old = false;
    void import('./pixelLetters').then(({ drawWords }) => {
      if (!old && canvas.current) return drawWords(canvas.current, text, Math.round(cell * scale * devicePixelRatio), colour, () => old);
    }).then(() => { if (!old) setFailed(false); }, () => { if (!old) setFailed(true); });
    return () => { old = true; };
  }, [text, cell, colour, scale, joined]);
  if (joined) return <span className={className} style={{ color: colour }}>{text}</span>;
  return (
    <span ref={line} className={`pixel-text ${className ?? ''}`} data-plain={narrow || failed || undefined}
      style={{ color: colour, width: `${width / 16}rem` }}>
      <canvas ref={canvas} aria-hidden="true" style={{ height: `${cell / 8}rem` }} />
      <span className="pixel-copy">{text}</span>
    </span>
  );
}
