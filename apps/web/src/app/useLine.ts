import type { Form } from '@1994/contract';
import { useCallback, useEffect, useRef } from 'react';
import { laterParts } from '../phone/view/useLater';
import type { Session } from '../session';
import { letGo, LetGo, type Line, type NowStore } from './now';
import type { OneTab } from './oneTab';
import { ran } from './useClock';

interface Options { session: Session; now: NowStore; form: Form; onError: (error: unknown) => void }
export type Connect = (options: Options) => Promise<Line>;
/** `newBook` throws the old practice book away first. `onGone` hears that another tab did so. */
export type Practise = (options: Options & { newBook: boolean; take?: boolean; onGone: (error: unknown) => void }) => Promise<Line>;

/** The one line to an old computer: in the cloud, or after a tap the copy in this browser. Never both. */
export function useLine(connect: Connect | null, practise: Practise, session: Session, now: NowStore, form: Form, tab: OneTab) {
  const opened = useRef<{ line: Promise<Line>; leave: () => void }>(undefined);

  const leave = useCallback(() => { opened.current?.leave(); opened.current = undefined; }, []);
  const open = useCallback((how: Connect, who: Session) => {
    leave();
    let left = false;
    // A line that was left can still get an answer. It must not write into the one that came after it. A tab that was asleep finds out here that another one works.
    const own: NowStore = { ...now, get: () => { tab.may(); return now.get(); }, set: (change) => { if (!left) now.set(change); } };
    const line = how({ session: who, now: own, form, onError: (error) => console.warn(error) });
    const mine = opened.current = { line, leave: () => { left = true; void line.then((l) => l.close(), () => undefined); } };
    // One that did not open is not kept, so the next tap opens a new one.
    line.catch(() => { if (opened.current === mine) opened.current = undefined; });
    return line;
  }, [leave, now, form, tab]);

  const cloud = useCallback(() => {
    if (!tab.may()) return Promise.reject(new LetGo());
    if (!connect) return Promise.reject(Error('There is no old computer to talk to'));
    return open(connect, session);
  }, [connect, open, session, tab]);
  const line = useCallback(() => opened.current?.line ?? cloud(), [cloud]);

  const start = useCallback((newBook = false) => void laterParts()
    .then(({ startPractice }) => startPractice({ now, session, practise, newBook, leave, open, cloud: connect ? cloud : undefined }))
    .catch((error: unknown) => { console.warn(error); now.set({ practice: 'broken' }); }), [cloud, connect, leave, now, open, practise, session]);

  // When somebody really looks at the page, and this is the tab that works. A page in the background starts no computer.
  useEffect(() => {
    let begun = false;
    const look = () => {
      if (document.visibilityState !== 'visible' || !begun) return;
      document.removeEventListener('visibilitychange', look);
      // The file of the line did not come. The next signal brings another try, and so does the next tap.
      if (connect && !opened.current) cloud().catch((error: unknown) => { console.error(error); now.set({ link: 'lost', lostAt: now.get().lostAt ?? ran() }); window.addEventListener('online', look, { once: true }); });
    };
    const unwatch = tab.watch((works) => {
      if (works) {
        begun = true;
        const practised = now.get().phone.mode === 'practice';
        // The other tab can have written down more about the entries.
        if (!now.get().working) now.set({ working: true, mine: session.mine(), waiting: session.toGo() });
        document.addEventListener('visibilitychange', look);
        if (practised) start(); else look();
      } else if (begun) {
        // The line goes first, so nothing is on its way any more. What another tab does from here on is not known to this page, so it
        // starts from what stands in the store when it works again.
        begun = false;
        leave();
        session.quiet();
        now.set({ ...letGo(now.get()), page: null, working: false });
      } else now.set({ working: false });
    });
    return () => {
      unwatch();
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('online', look);
      leave();
    };
  }, [connect, cloud, leave, now, session, start, tab]);

  return { line, start, leave };
}
