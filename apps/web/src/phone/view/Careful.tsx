import { useEffect, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { READ_FIRST, readFirst } from './readFirst';

/** It keeps its place, its words and the focus. Not in a style sheet, because it stands on the phone, on the desk and on the dark glass. */
const QUIET = { background: '#eceff0', boxShadow: 'none', color: '#565b53', cursor: 'default', transform: 'none' };

interface Props {
  /** The question that it answers. Another one, or the same one asked again, has another name. */
  what: string;
  className?: string;
  /** An answer is on its way. */
  busy?: boolean;
  onAnswer: (e: MouseEvent) => void;
  children: ReactNode;
}

/** The button of every answer after which something is typed, put back or given up. It answers only what the person could read.
 *  test/phone/careful.test.ts goes through all files and finds a button that does such a thing without it. */
export function Careful({ what, className, busy, onAnswer, children }: Props) {
  const [, draw] = useState(0);
  const [first] = useState(() => readFirst());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const again = () => draw((n) => n + 1);
    const wait = (ms: number) => { timer = setTimeout(() => { if (!first.ripe(what)) wait(20); again(); }, ms); };
    // Nobody reads a page that is not in front.
    const look = () => {
      clearTimeout(timer);
      const seen = document.visibilityState === 'visible';
      first.shows(seen ? what : undefined);
      if (seen) wait(READ_FIRST);
      again();
    };
    document.addEventListener('visibilitychange', look);
    look();
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', look); };
  }, [first, what]);

  const quiet = busy || !first.ripe(what);
  const down = ({ pointerId }: PointerEvent) => {
    first.begins(what);
    // It can go up anywhere, also outside of this button.
    const up = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      first.ends();
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
  };
  return (
    // Not `disabled`: that would throw the keyboard off the button.
    <button
      type="button" className={className} aria-disabled={quiet} style={quiet ? QUIET : undefined} onPointerDown={down}
      onKeyDown={(e: KeyboardEvent) => { if (e.key !== 'Enter' && e.key !== ' ') return; if (e.repeat) first.repeats(); else first.begins(what, true); }}
      onKeyUp={() => first.ends()} onBlur={() => first.leaves()}
      onClick={(e) => { if (first.answers(what) && !busy) onAnswer(e); }}
    >{children}</button>
  );
}
