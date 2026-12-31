import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { Crop } from './letters';
import { bend, dotsAlong, freeBelow, straight, wayOut, type Dot } from './dots';
import type { BoxAt, OldPicture } from './types';
import './thread.css';

interface Props {
  /** The element that holds both screens. The line is drawn over it. */
  root: RefObject<HTMLElement | null>;
  picture?: OldPicture;
  crop: Crop;
  /** The box being typed now. Without one there is no line. */
  box?: BoxAt;
  /** Changes with each new box, so the line is drawn again. */
  name?: string;
  /** Side by side on a desk, one above the other on a phone. */
  way: 'across' | 'down';
}

/** Where the dots go right now, from the real places of the two boxes on the page. */
function measure(root: HTMLElement, picture: OldPicture, crop: Crop, box: BoxAt, way: Props['way']): Dot[] {
  const old = root.querySelector('[data-link="old"]')?.getBoundingClientRect();
  const glass = root.querySelector('[data-link="old"]')?.closest('.old')?.getBoundingClientRect();
  const row = root.querySelector('[data-link="phone"]')?.getBoundingClientRect();
  const page = root.querySelector('.ph')?.getBoundingClientRect();
  if (!old || !glass || !row || !page || !old.width) return [];
  const base = root.getBoundingClientRect();
  const cell = glass.width / crop.cols;
  const y = old.top + old.height / 2 - base.top;
  const rowY = Math.min(Math.max(row.top + Math.min(row.height, 88) / 2, page.top + 8), page.bottom - 8) - base.top;
  if (way === 'across') {
    const inside = wayOut(picture, box, crop).map(([r, c]): Dot => ({ x: glass.left - base.left + (c - crop.col + 0.5) * cell, y: glass.top - base.top + (r - crop.row + 0.5) * old.height, round: 0 }));
    return [...inside, ...dotsAlong(bend([glass.right - base.left + 4, inside.at(-1)?.y ?? y], [row.left - base.left + 3, rowY], 'across'))];
  }
  const x = old.left - base.left + cell * 1.5;
  const under = freeBelow(picture, box, box[1] + 1, crop).map((r): Dot => ({ x, y: glass.top - base.top + (r - crop.row + 0.5) * old.height, round: 0 }));
  const gutter = page.left - base.left + 8;
  const top = page.top - base.top;
  return [...under, ...dotsAlong([...bend([x, glass.bottom - base.top + 4], [gutter, top + 14], 'down'), ...straight([gutter, top + 14], [gutter, Math.max(top + 14, row.top - base.top)])])];
}

/** Windows that lie over the old program hide the line too. */
function uncovered(root: HTMLElement, dots: Dot[]): Dot[] {
  const own = root.querySelector<HTMLElement>('#win-program');
  if (!own) return dots;
  const base = root.getBoundingClientRect();
  const over = [...root.querySelectorAll<HTMLElement>('.win')].filter((w) => Number(w.style.zIndex) > Number(own.style.zIndex)).map((w) => w.getBoundingClientRect());
  return dots.filter((d) => !over.some((r) => d.x > r.left - base.left - 4 && d.x < r.right - base.left + 9 && d.y > r.top - base.top - 4 && d.y < r.bottom - base.top + 9));
}

const same = (a: Dot[], b: Dot[]) => a.length === b.length && a.every((d, i) => d.x === b[i]!.x && d.y === b[i]!.y);

export function Thread({ root, picture, crop, box, name, way }: Props) {
  const [dots, setDots] = useState<Dot[]>([]);
  const [going, setGoing] = useState<Dot[]>([]);
  const last = useRef<Dot[]>([]);
  const { row, col, rows, cols } = crop;

  // While a box is being typed the two ends can move (a dragged window, a scroll), so look on every frame.
  useLayoutEffect(() => {
    let frame = 0;
    const look = () => {
      const now = root.current && picture && box ? uncovered(root.current, measure(root.current, picture, { row, col, rows, cols }, box, way)) : [];
      if (!same(now, last.current)) { last.current = now; setDots(now); }
      if (box) frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [root, picture, box, way, row, col, rows, cols]);

  // The old line runs home into the phone when its box is done.
  useEffect(() => {
    if (!name) return;
    return () => {
      setGoing(last.current);
      setTimeout(() => setGoing([]), 220);
    };
  }, [name]);

  return (
    <svg className="thread" aria-hidden="true">
      {going.length > 0 && <Dots dots={going} leaving />}
      {dots.length > 0 && <Dots key={name} dots={dots} />}
    </svg>
  );
}

function Dots({ dots, leaving }: { dots: Dot[]; leaving?: boolean }) {
  const n = dots.length;
  const square = (d: Dot, i: number, grow: number) => (
    <rect key={i} x={d.x - 2 - grow} y={d.y - 2 - grow} width={4 + 2 * grow} height={4 + 2 * grow} rx={d.round + (d.round ? grow : 0)} style={{ '--i': (leaving ? i : n - i) / n } as CSSProperties} />
  );
  return (
    <g className={leaving ? 'thread-leaves' : 'thread-comes'}>
      <g className="thread-edge">{dots.map((d, i) => square(d, i, 1))}</g>
      <g className="thread-line">{dots.map((d, i) => square(d, i, 0))}</g>
    </g>
  );
}
