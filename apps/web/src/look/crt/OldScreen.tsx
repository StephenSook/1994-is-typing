// <OldScreen screen={state} label="The old program" /> draws the machine's own cells, sharp at every pixel ratio.
// screen   from applyScreen(old, event), event = the contract's 'screen' message. null = dark glass, nothing came yet.
// glass    'window' (default), 'room' (bent, 20 units of dark border) or 'off' (plain, and always so with reduced motion).   zoom   1 or 2, letters 8 or 16 wide.
// heavy    thicker letters with bigger dots, from pixel ratio 2 on.
// follow   { rows: 13 } on narrow phones: whole columns only, as many as the parent has room for, moving to `box`, or without one to `near`.
// box      { row, col, length } of the box being typed (BoxRule.at).   power   'off' closes the tube, 'on' warms it up.
// age      seconds since the last signal. From 2 on the picture is dimmed. The page itself writes "12 s old".
// label, lang   for screen readers: what this is, and the old program's language.   canCopy   its text can be selected.
// onView   gives the OldScreenView, for a 3D texture (view.flat, onDraw) or the glow on the desk (view.light()).
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import './crt.css';
import type { Box } from './follow.ts';
import type { ScreenState } from './state.ts';
import { news, screenText } from './twin.ts';
import { OldScreenView, type Wishes } from './view.ts';

export interface OldScreenProps {
  screen: ScreenState | null;
  label: string;
  lang?: string;
  glass?: Wishes['glass'];
  /** 0.5 only from pixel ratio 2 on: a letter needs 8 display pixels. */
  zoom?: 0.5 | 1 | 1.5 | 2;
  heavy?: boolean;
  follow?: { rows: number; near?: Box | null } | null;
  box?: Box | null;
  power?: Wishes['power'];
  age?: number;
  canCopy?: boolean;
  /** Nobody is told what changes on it. Its words are there for whoever goes to them. */
  quiet?: boolean;
  onView?: (view: OldScreenView | null) => void;
}

/** Speak and update the text only after the machine has been quiet this long. */
const QUIET_MS = 700;

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)');
const watchCalm = (run: () => void) => {
  const m = calm();
  m?.addEventListener('change', run);
  return () => m?.removeEventListener('change', run);
};

export function OldScreen({ screen, label, lang, glass = 'window', zoom = 1, heavy = false, follow = null, box = null, power = 'on', age = 0, canCopy = false, quiet = false, onView }: OldScreenProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<OldScreenView | null>(null);
  const [width, setWidth] = useState(0);
  const [letters, setLetters] = useState(true);
  const still = useSyncExternalStore(watchCalm, () => calm()?.matches ?? false, () => false);
  const followRows = follow?.rows ?? 0;

  useLayoutEffect(() => {
    const v = new OldScreenView(host.current!);
    v.set({ onLetters: setLetters });
    view.current = v;
    onView?.(v);
    return () => { view.current = null; onView?.(null); v.end(); };
  }, [onView]);

  useLayoutEffect(() => {
    const parent = host.current?.parentElement;
    if (!parent || followRows === 0) return;
    const measure = () => {
      const s = getComputedStyle(parent);
      setWidth(parent.clientWidth - parseFloat(s.paddingLeft || '0') - parseFloat(s.paddingRight || '0'));
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(measure);
    watch.observe(parent);
    return () => watch.disconnect();
  }, [followRows]);

  const [row, col, length] = box ? [box.row, box.col, box.length] : [-1, 0, 0];
  const near = follow?.near;
  const [nearRow, nearCol, nearLength] = near ? [near.row, near.col, near.length] : [-1, 0, 0];
  useLayoutEffect(() => {
    view.current?.set({ glass, zoom, heavy, power, age, still, room: followRows && width > 0 ? { width, rows: followRows } : null, box: row < 0 ? null : { row, col, length }, near: nearRow < 0 ? null : { row: nearRow, col: nearCol, length: nearLength } });
  }, [glass, zoom, heavy, power, age, still, followRows, width, row, col, length, nearRow, nearCol, nearLength, onView]);
  useLayoutEffect(() => view.current?.show(screen), [screen, onView]);

  const words = useQuietWords(screen);
  return (
    <div ref={host} className="crt" role="group" aria-label={label} data-letters={letters ? undefined : 'none'}>
      <pre className="crt-words" lang={lang} dir="ltr" data-can-copy={canCopy || undefined}>{words.text}</pre>
      <p className="crt-say" role="status" lang={lang}>{quiet ? '' : words.say}</p>
    </div>
  );
}

const NO_WORDS = { text: '', say: '' };
/** The screen's words, a moment after the typing stopped, and what to say about them. */
function useQuietWords(screen: ScreenState | null): typeof NO_WORDS {
  const [words, setWords] = useState(NO_WORDS);
  // They go together with the picture, and not a moment later.
  if (!screen && words !== NO_WORDS) setWords(NO_WORDS);
  const told = useRef<ScreenState | null>(null);
  useEffect(() => {
    if (!screen) { told.current = null; return; }
    const t = setTimeout(() => {
      const say = news(told.current, screen);
      told.current = screen;
      const text = screenText(screen).join('\n');
      // What was said of a picture that is gone is not said any more.
      setWords((old) => (old.text === text ? old : { text, say }));
    }, QUIET_MS);
    return () => clearTimeout(t);
  }, [screen]);
  return words;
}
