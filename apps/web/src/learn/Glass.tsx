// A piece of an old screen, painted from its own letters and colours. Only the frame around the box is ours.
import { useEffect, useLayoutEffect, useRef } from 'react';
import '../look/crt/crt.css';
import { OldScreenView } from '../look/crt/view';
import type { Picture } from './session';

/** `look` calls back with each new picture. `lit` marks the box that the hands are in. */
export function Glass({ look, rows, lit }: { look: (show: (p: Picture) => void) => () => void; rows: number; lit: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLElement>(null);
  const view = useRef<OldScreenView | null>(null);
  const at = useRef<Picture['at']>(null);
  const mark = useRef(lit);

  const place = () => {
    const [f, v, a] = [frame.current, view.current, at.current];
    if (!f || !v) return;
    const s = v.shows;
    const seen = mark.current && a && a[0] >= s.row && a[0] < s.row + s.rows;
    f.hidden = !seen;
    if (!seen) return;
    const left = Math.max(0, a[1] - s.col);
    f.style.transform = `translate(${left * 8}px, ${(a[0] - s.row) * 16}px)`;
    f.style.width = `${Math.max(0, Math.min(a[1] + a[2] - s.col, s.cols) - left) * 8}px`;
  };
  useLayoutEffect(() => { mark.current = lit; place(); });

  useLayoutEffect(() => {
    const el = host.current!;
    const v = new OldScreenView(el);
    view.current = v;
    // A mouse or a finger can turn the page while many screens draw, so they have flat glass and no lights.
    const size = () => { v.set({ glass: 'off', room: { width: el.parentElement!.clientWidth, rows }, onDraw: place }); };
    size();
    const watch = new ResizeObserver(size);
    watch.observe(el.parentElement!);
    return () => { watch.disconnect(); view.current = null; v.end(); };
  }, [rows]);

  useEffect(() => look((p) => {
    at.current = p.at;
    const near = p.at && { row: p.at[0], col: p.at[1], length: p.at[2] };
    view.current?.set({ box: near, near });
    view.current?.show(p.screen);
  }), [look]);

  return <div className="glass" aria-hidden="true" style={{ blockSize: rows * 16 }}><div ref={host} className="crt" /><i ref={frame} hidden /></div>;
}
