import { useEffect, useRef } from 'react';
import { useTextScale } from './useSize';
import './pixel-text.css';

/** Words in the letters of the old program. Screen readers get the plain words. */
export function PixelText({ text, cell = 12, colour = '#15181a', className }: { text: string; cell?: number; colour?: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const length = [...text].length;
  const scale = useTextScale();
  useEffect(() => {
    let old = false;
    // The dots come from the same files as the old screen. Without them the words are still there for everybody who hears the page.
    void import('./pixelLetters').then(({ drawWords }) => {
      if (!old && canvas.current) return drawWords(canvas.current, text, Math.round(cell * scale * devicePixelRatio), colour, () => old);
    }).catch(() => canvas.current?.parentElement?.setAttribute('data-plain', ''));
    return () => { old = true; };
  }, [text, cell, colour, scale]);
  return (
    <span className={`pixel-text ${className ?? ''}`} style={{ height: `${cell / 8}rem`, width: `${(length * cell) / 16}rem` }}>
      <canvas ref={canvas} aria-hidden="true" />
      <span className="sr-only">{text}</span>
    </span>
  );
}
