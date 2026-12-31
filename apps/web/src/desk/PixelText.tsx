import { useEffect, useRef } from 'react';
import { useTextScale } from './useSize';
import './pixel-text.css';

/** Scripts that the old letters cannot write: from right to left, or with letters that join. */
const JOINED = /[\u0530-\u1cff\u2c00-\uffff]|[\u{10000}-\u{10ffff}]/u;

/** Words in the letters of the old program. Screen readers get the plain words, and so does everybody whose script the old letters cannot write. */
export function PixelText({ text, cell = 12, colour = '#15181a', className }: { text: string; cell?: number; colour?: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const length = [...text].length;
  const scale = useTextScale();
  const plain = JOINED.test(text);
  useEffect(() => {
    if (plain) return;
    let old = false;
    // The dots come from the same files as the old screen. Without them the words are still there for everybody who hears the page.
    void import('./pixelLetters').then(({ drawWords }) => {
      if (!old && canvas.current) return drawWords(canvas.current, text, Math.round(cell * scale * devicePixelRatio), colour, () => old);
    }).catch(() => canvas.current?.parentElement?.setAttribute('data-plain', ''));
    return () => { old = true; };
  }, [text, cell, colour, scale, plain]);
  if (plain) return <span className={className} style={{ color: colour }}>{text}</span>;
  return (
    <span className={`pixel-text ${className ?? ''}`} style={{ color: colour, height: `${cell / 8}rem`, width: `${(length * cell) / 16}rem` }}>
      <canvas ref={canvas} aria-hidden="true" />
      <span className="sr-only">{text}</span>
    </span>
  );
}
