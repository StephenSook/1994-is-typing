import { useEffect, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { Spot, WindowId } from './windows';
import { useWords } from '../../words/use';

interface Props {
  id: WindowId;
  title: string;
  spot: Spot;
  width: number;
  order: number;
  /** Height that is free under the title bar, down to the end of the desk. */
  room: number;
  front: boolean;
  /** What the shop told is away for a moment. The window keeps its height, so nothing jumps when it comes back. */
  keeps?: boolean;
  /** Changes each time a person opens this window. */
  asked?: object;
  onFront: (id: WindowId) => void;
  onMove: (id: WindowId, to: Spot) => void;
  onClose: (id: WindowId) => void;
  /** Sits on the top edge of the window. */
  sitter?: ReactNode;
  children: ReactNode;
}

const STEPS: Record<string, readonly [number, number]> = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };

export function Window({ id, title, spot, width, order, room, front, keeps, asked, onFront, onMove, onClose, sitter, children }: Props) {
  const { t } = useWords();
  const self = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const height = useRef(0);
  useLayoutEffect(() => {
    const { style } = body.current!;
    if (keeps) { if (height.current) style.minHeight = `${height.current}px`; return; }
    style.minHeight = '';
    height.current = body.current!.offsetHeight;
  });
  const grip = useRef<{ x: number; y: number }>(undefined);

  // A window that a person asked for takes the keyboard. The first windows of the page do not.
  useEffect(() => { if (asked) self.current?.focus(); }, [asked]);

  const down = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest('.win-close')) return;
    grip.current = { x: e.clientX - spot.x, y: e.clientY - spot.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const drag = (e: PointerEvent) => { if (grip.current) onMove(id, { x: e.clientX - grip.current.x, y: e.clientY - grip.current.y }); };
  const up = () => { grip.current = undefined; };
  const keys = (e: KeyboardEvent) => {
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    onMove(id, { x: spot.x + step[0], y: spot.y + step[1] });
  };

  // While a person types in the old program, Esc is a key of that program. It is then already used, and the window stays.
  return (
    <section
      ref={self} className="win" id={`win-${id}`} data-front={front || undefined} aria-label={title} tabIndex={-1}
      style={{ '--room': `${room}px`, width, zIndex: order, transform: `translate(${spot.x}px, ${spot.y}px)` } as CSSProperties} onPointerDownCapture={() => onFront(id)} onFocusCapture={() => onFront(id)}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); onClose(id); } }}
    >
      {sitter}
      <div className="win-frame">
        <header className="win-bar" onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up}>
          <button type="button" className="win-close" aria-label={t('closeWindow', { title })} onClick={() => onClose(id)} />
          <button type="button" className="win-title" aria-label={t('moveWindow', { title })} onKeyDown={keys}><h2>{title}</h2></button>
        </header>
        <div ref={body} className="win-body">{children}</div>
      </div>
    </section>
  );
}
