import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { OldScreen, type OldScreenProps } from '../look/crt';
import type { OldScreenView } from '../look/crt';
import { direction } from '../words';
import { useWords } from '../words/use';
import type { BoxAt, OldPicture } from './types';
import './old-glass.css';

interface Props extends Pick<OldScreenProps, 'glass' | 'zoom' | 'follow' | 'canCopy' | 'lang' | 'quiet'> {
  picture?: OldPicture;
  label: string;
  /** The box that is being typed now. It gets a frame around it, never a new colour. */
  box?: BoxAt;
  /** Milliseconds without a word from the machine. The last picture goes dim. */
  silentFor?: number;
  /** The words under a picture that went dim. */
  silentWords?: string;
  dark?: boolean;
  /** For the line from the box to the phone. */
  onView?: (view: OldScreenView | null) => void;
  /** Shown on the glass in place of the picture, for example while the computer starts. */
  children?: ReactNode;
}

/** The glass of the old computer: the program's own picture, or a card while there is none. */
export function OldGlass({ picture, label, box, silentFor, silentWords, dark, onView, children, ...look }: Props) {
  const [view, setView] = useState<OldScreenView | null>(null);
  const tell = useCallback((v: OldScreenView | null) => { setView(v); onView?.(v); }, [onView]);
  const side = direction(useWords().lang);
  const on = !dark && !children;
  const [row, col, length] = box ?? [];
  return (
    <div className="old" data-silent={silentFor !== undefined || undefined}>
      <OldScreen
        {...look} label={label} screen={children ? null : picture ?? null} power={dark ? 'off' : 'on'} age={(silentFor ?? 0) / 1000} onView={tell}
        box={row === undefined ? null : { row, col: col!, length: length! }}
      />
      {on && box && view && <BoxFrame view={view} box={box} />}
      {children && <div className="old-card" dir={side}>{children}</div>}
      {silentWords && on && <p className="old-silent" dir={side}>{silentWords}</p>}
    </div>
  );
}

/** A thin frame around the box, outside its cells. It follows the bend of the glass and the walk of the picture on a phone. */
function BoxFrame({ view, box }: { view: OldScreenView; box: BoxAt }) {
  const line = useRef<SVGPathElement>(null);
  const [row, col, length] = box;
  useEffect(() => {
    let frame = 0;
    let last = '';
    const look = () => {
      const svg = line.current?.ownerSVGElement;
      if (svg) {
        const base = svg.getBoundingClientRect();
        const scale = svg.clientWidth ? base.width / svg.clientWidth : 1;
        const d = around(view, row, col, length).map(([x, y], i) => `${i ? 'L' : 'M'}${((x - base.left) / scale).toFixed(1)} ${((y - base.top) / scale).toFixed(1)}`).join('');
        if (d !== last) line.current?.setAttribute('d', d ? `${d}Z` : '');
        last = d;
      }
      frame = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(frame);
  }, [view, row, col, length]);
  return <svg className="old-box" aria-hidden="true"><path ref={line} data-link="old" /></svg>;
}

/** The corners of the box and some points between them, because the glass is bent. */
function around(view: OldScreenView, row: number, col: number, length: number): [number, number][] {
  const { shows } = view;
  const left = Math.max(col, shows.col);
  const right = Math.min(col + length, shows.col + shows.cols);
  if (row < shows.row || row >= shows.row + shows.rows || right <= left) return [];
  const steps = Array.from({ length: 9 }, (_, i) => left + ((right - left) * i) / 8);
  return [...steps.map((c) => view.placeOf(row, c)), ...steps.reverse().map((c) => view.placeOf(row + 1, c))];
}
