import { useEffect, useRef } from 'react';
import { drawText } from './letters';
import { useTextScale } from './useSize';

/** Words in the letters of the old program. Screen readers get the plain words. */
export function PixelText({ text, cell = 12, colour = '#15181a', className }: { text: string; cell?: number; colour?: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const length = [...text].length;
  const scale = useTextScale();
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const px = Math.round(cell * scale * devicePixelRatio);
    el.width = length * px;
    el.height = px * 2;
    drawText(ctx, text, px, colour);
  }, [text, cell, colour, length, scale]);
  return (
    <span className={className} style={{ display: 'inline-block', flex: 'none', height: `${cell / 8}rem`, width: `${(length * cell) / 16}rem` }}>
      <canvas ref={canvas} aria-hidden="true" style={{ display: 'block', width: '100%', height: '100%', imageRendering: 'pixelated' }} />
      <span className="sr-only">{text}</span>
    </span>
  );
}
