import type { Form } from '@1994/contract';
import { useCallback, useEffect, useRef } from 'react';
import type { Session } from '../session';
import { atRest, type Line, type NotStarted, type NowStore } from './now';

interface Options { session: Session; now: NowStore; form: Form; onError: (error: unknown) => void }
export type Connect = (options: Options) => Promise<Line>;
/** `newBook` throws the old practice book away first. `onGone` hears that another tab did so. */
export type Practise = (options: Options & { newBook: boolean; onGone: (error: unknown) => void }) => Promise<Line>;

const why = (error: unknown) => (error instanceof Error && 'why' in error ? (error.why as NotStarted) : 'broken');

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
    opened.current = { line, leave: () => { left = true; void line.then((l) => l.close(), () => undefined); } };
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
      if (connect && !opened.current) cloud().catch((error: unknown) => { opened.current = undefined; console.error(error); now.set({ link: 'lost', lostAt: now.get().lostAt ?? Date.now() }); });
    };
    document.addEventListener('visibilitychange', look);
    look();
    return () => {
      document.removeEventListener('visibilitychange', look);
      leave();
    };
  }, [connect, cloud, leave, now]);

  const start = useCallback((newBook = false) => {
    const own = session.practice();
    const { link } = now.get();
    const blank = { shopId: undefined, askedAt: undefined, quietFrom: undefined, typed: undefined, cut: undefined, lostAt: undefined, form: undefined, stored: undefined, question: undefined };
    leave();
    now.set({ ...atRest(true, own.mine(), 0), ...blank, link: 'opening', phone: { mode: 'practice' }, practice: 'starting', askedAt: Date.now() });
    // It did not start, or its book is gone. Either way nothing that it said stays on the page.
    const onGone = (error: unknown) => {
      console.warn(error);
      leave();
      now.set({ ...atRest(!!connect, session.mine(), session.toGo()), ...blank, link, practice: why(error) });
      if (connect) cloud().catch(() => undefined);
    };
    open((options) => practise({ ...options, newBook, onGone }), own).catch(onGone);
  }, [cloud, connect, leave, now, open, practise, session]);

  return { line, start, leave };
}
