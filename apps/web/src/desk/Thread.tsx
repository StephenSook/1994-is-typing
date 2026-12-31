import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { OldScreenView } from '../look/crt';
import { bend, dotsAlong, freeBelow, straight, wayBack, wayOut, type Dot } from './dots';
import type { BoxAt, OldPicture } from './types';
import './thread.css';

interface Props {
  /** The element that holds both screens. The line is drawn over it. */
  root: RefObject<HTMLElement | null>;
  /** The old screen that is on the page now. It knows where its letters are. */
  view: OldScreenView | null;
  picture?: OldPicture;
  /** The box being typed now. Without one there is no line. */
  box?: BoxAt;
  /** Changes with each new box, so the line is drawn again. */
  name?: string;
  /** Side by side on a desk, one above the other on a phone. */
  way: 'across' | 'down';
  /** The power is off. Then nothing runs home, it is all gone at once. */
  dark?: boolean;
}

/** Where the dots go right now, from the real places of the two boxes on the page. */
function measure(root: HTMLElement, view: OldScreenView, picture: OldPicture, box: BoxAt, way: Props['way']): Dot[] {
  const row = root.querySelector('[data-link="phone"]')?.getBoundingClientRect();
  const page = root.querySelector('.ph')?.getBoundingClientRect();
  if (!row || !page) return [];
  const base = root.getBoundingClientRect();
  const { shows } = view;
  const at = (r: number, c: number) => { const [x, y] = view.placeOf(r, c); return [x - base.left, y - base.top] as const; };
  const middle = ([r, c]: readonly [number, number]): Dot => { const [x, y] = at(r + 0.5, c + 0.5); return { x, y, round: 0 }; };
  // A row that is half out of view keeps the line inside the phone.
  const rowY = Math.min(Math.max(row.top + Math.min(row.height, 88) / 2, page.top + 8), page.bottom - 8) - base.top;
  const [edge] = at(box[0], shows.col + shows.cols);
  if (way === 'across') {
    const back = page.left + page.width / 2 - base.left < edge / 2;
    const inside = (back ? wayBack : wayOut)(picture, box, shows).map(middle);
    const y = inside.at(-1)?.y ?? at(box[0] + 0.5, 0)[1];
    const [from, to] = back ? [at(box[0], shows.col)[0] - 4, page.right - base.left - 3] : [edge + 4, row.left - base.left + 3];
    return [...inside, ...dotsAlong(bend([from, y], [to, rowY], 'across'))];
  }
  if (box[0] < shows.row || box[0] >= shows.row + shows.rows) return [];
  const [x] = at(0, box[1] + 1.5);
  const under = freeBelow(picture, box, box[1] + 1, shows).map((r) => middle([r, box[1] + 1]));
  const rtl = getComputedStyle(root).direction === 'rtl';
  const gutter = (rtl ? page.right - 8 : page.left + 8) - base.left;
  const top = page.top - base.top;
  const [, bottom] = at(shows.row + shows.rows, 0);
  return [...under, ...dotsAlong([...bend([x, bottom + 4], [gutter, top + 14], 'down'), ...straight([gutter, top + 14], [gutter, Math.max(top + 14, row.top - base.top)])])];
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

export function Thread({ root, view, picture, box, name, way, dark }: Props) {
  const [dots, setDots] = useState<Dot[]>([]);
  const [going, setGoing] = useState<Dot[]>([]);
  const last = useRef<Dot[]>([]);

  // The old line runs home into the phone when its box is done. This stands before the measuring, which forgets where it was.
  useLayoutEffect(() => {
    const send = (old: Dot[]) => { last.current = []; setDots([]); setGoing(old); };
    send(dark ? [] : last.current);
    const home = setTimeout(() => setGoing([]), 220);
    return () => clearTimeout(home);
  }, [name, dark]);

  // While a box is being typed the two ends can move (a dragged window, a scroll), so look on every frame.
  useLayoutEffect(() => {
    let frame = 0;
    const look = () => {
      const now = root.current && view && picture && box ? uncovered(root.current, measure(root.current, view, picture, box, way)) : [];
      if (!same(now, last.current)) { last.current = now; setDots(now); }
      if (box) frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [root, view, picture, box, way, name]);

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
