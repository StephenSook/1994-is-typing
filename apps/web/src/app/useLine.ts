import type { Form } from '@1994/contract';
import { useCallback, useEffect, useRef } from 'react';
import { laterParts } from '../phone/view/useLater';
import type { Session } from '../session';
import type { Line, NowStore } from './now';

interface Options { session: Session; now: NowStore; form: Form; onError: (error: unknown) => void }
export type Connect = (options: Options) => Promise<Line>;
/** `newBook` throws the old practice book away first. `onGone` hears that another tab did so. */
export type Practise = (options: Options & { newBook: boolean; onGone: (error: unknown) => void }) => Promise<Line>;

/** The one line to an old computer: in the cloud, or after a tap the copy in this browser. Never both. */
export function useLine(connect: Connect | null, practise: Practise, session: Session, now: NowStore, form: Form) {
  const opened = useRef<{ line: Promise<Line>; leave: () => void }>(undefined);

  const leave = useCallback(() => { opened.current?.leave(); opened.current = undefined; }, []);
  const open = useCallback((how: Connect, who: Session) => {
    leave();
    let left = false;
    // A line that was left can still get an answer. It must not write into the one that came after it.
    const own: NowStore = { ...now, set: (change) => { if (!left) now.set(change); } };
    const line = how({ session: who, now: own, form, onError: (error) => console.warn(error) });
    const mine = opened.current = { line, leave: () => { left = true; void line.then((l) => l.close(), () => undefined); } };
    // One that did not open is not kept, so the next tap opens a new one.
    line.catch(() => { if (opened.current === mine) opened.current = undefined; });
    return line;
  }, [leave, now, form]);

  const cloud = useCallback(() => {
    if (!connect) return Promise.reject(Error('There is no old computer to talk to'));
    return open(connect, session);
  }, [connect, open, session]);
  const line = useCallback(() => opened.current?.line ?? cloud(), [cloud]);

  // Once, when somebody really looks at the page. A page in the background starts no computer.
  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', look);
      // The file of the line did not come. The next signal brings another try, and so does the next tap.
      if (connect && !opened.current) cloud().catch((error: unknown) => { console.error(error); now.set({ link: 'lost', lostAt: now.get().lostAt ?? Date.now() }); window.addEventListener('online', look, { once: true }); });
    };
    document.addEventListener('visibilitychange', look);
    look();
    return () => {
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('online', look);
      leave();
    };
  }, [connect, cloud, leave, now]);

  const start = useCallback((newBook = false) => void laterParts()
    .then(({ startPractice }) => startPractice({ now, session, practise, newBook, leave, open, cloud: connect ? cloud : undefined }))
    .catch((error: unknown) => { console.warn(error); now.set({ practice: 'broken' }); }), [cloud, connect, leave, now, open, practise, session]);

  return { line, start, leave };
}
