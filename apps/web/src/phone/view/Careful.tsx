import { useEffect, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { READ_FIRST, readFirst } from './readFirst';

/** It keeps its place, its words and the focus. Not in a style sheet, because it stands on the phone, on the desk and on the dark glass. */
const QUIET = { background: '#eceff0', boxShadow: 'none', color: '#565b53', cursor: 'default', transform: 'none' };
/** A timer that is later than this, in milliseconds, tells that the page was busy. */
const LATE = 100;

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
  /** How many answers it gave. After each one the question has to stand for a second again. */
  const [given, give] = useState(0);
  const [first] = useState(() => readFirst());
  const question = `${given} ${what}`;
  /** The question that stood long enough. Only the timer says so: the page can be drawn again for another reason right after it was busy, before the tap from that time. */
  const [ready, setReady] = useState<string>();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wait = (ms: number, once = false) => {
      const due = performance.now() + ms;
      timer = setTimeout(() => {
        // It comes late, so the page was busy. A tap from that time can still wait, and it has to find the button quiet.
        const late = !once && performance.now() - due > LATE;
        if (late || !first.ripe(what)) wait(20, late || once); else setReady(question);
      }, ms);
    };
    // Nobody reads a page that is not in front.
    const look = () => {
      clearTimeout(timer);
      const seen = document.visibilityState === 'visible';
      first.shows(seen ? what : undefined);
      setReady(undefined);
      if (seen) wait(READ_FIRST);
    };
    document.addEventListener('visibilitychange', look);
    look();
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', look); };
  }, [first, what, question]);

  const quiet = busy || ready !== question || !first.ripe(what);
  /** A busy page hears late of an early tap. Some browsers give it the time at which the page heard of it. But the button was not drawn ready then. */
  const begins = (at: number, by: number | 'key') => { first.begins(what, quiet ? -Infinity : at, by); };
  const down = ({ pointerId, timeStamp }: PointerEvent) => {
    begins(timeStamp, pointerId);
    // It can go up anywhere, also outside of this button.
    const up = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (e.type === 'pointerup') first.ends(pointerId); else first.leaves(pointerId);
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
      onKeyDown={(e: KeyboardEvent) => { if (e.key !== 'Enter' && e.key !== ' ') return; if (e.repeat) first.repeats(); else begins(e.timeStamp, 'key'); }}
      onKeyUp={() => first.ends('key')} onBlur={() => first.leaves('key')}
      onClick={(e) => { if (!quiet && first.answers(what, e.detail > 0)) { give((n) => n + 1); onAnswer(e); } }}
    >{children}</button>
  );
}
