import { useEffect, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { READ_FIRST, readFirst } from './readFirst';

/** It keeps its place, its words and the focus. Not in a style sheet, because it stands on the phone, on the desk and on the dark glass. */
const QUIET = { background: '#eceff0', boxShadow: 'none', color: '#565b53', cursor: 'default', transform: 'none' };
/** The second is counted in pieces of this length, in milliseconds. A piece that ends later than this tells that the page was busy. */
const TICK = 100;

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
  /** The question that stood long enough, and since when it may be answered. Only the timer says so, whatever else draws the page. */
  const [ready, setReady] = useState<{ question: string; at: number }>();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let frame = 0;
    // Only time in which the page was awake counts. While it was busy nobody saw a change, and a tap from that time can still wait. A late piece counts
    // a tenth, whatever its length, so that the button gets ready in the end also on a page that is always busy.
    const wait = (left: number) => {
      const due = performance.now() + TICK;
      timer = setTimeout(() => {
        const now = performance.now();
        const next = left - (now - due > TICK ? TICK / 10 : TICK);
        if (next > 0 || !first.ripe(what)) wait(next); else setReady({ question, at: now });
      }, TICK);
    };
    const look = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      first.shows();
      setReady(undefined);
      // Nobody reads a page that is not in front, or a question that is not painted yet. The timer after a frame runs when that frame is out.
      if (document.visibilityState === 'visible') frame = requestAnimationFrame(() => { timer = setTimeout(() => { first.shows(what); wait(READ_FIRST); }); });
    };
    document.addEventListener('visibilitychange', look);
    look();
    return () => { clearTimeout(timer); cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', look); };
  }, [first, what, question]);

  const quiet = busy || ready?.question !== question || !first.ripe(what);
  /** To a quiet button every press is for no question. Its click is asked too, so that the next press does not pay for it.
   *  A busy page hears late of an early tap. Some browsers give it the time at which the page heard of it. But the button was not drawn ready then. */
  const begins = (at: number, by: number | 'key') => { first.begins(quiet || at < ready.at ? '' : what, at, by); };
  const down = ({ pointerId, timeStamp }: PointerEvent) => {
    begins(timeStamp, pointerId);
    // It can go up anywhere, also outside of this button.
    const up = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (e.type === 'pointerup') first.ends(pointerId, e.timeStamp); else first.leaves(pointerId);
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
      onClick={(e) => { if (first.answers(quiet ? '' : what, e.detail > 0)) { give((n) => n + 1); onAnswer(e); } }}
    >{children}</button>
  );
}
