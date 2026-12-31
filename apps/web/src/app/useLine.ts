import type { Form } from '@1994/contract';
import { useCallback, useEffect, useRef } from 'react';
import type { Session } from '../session';
import type { Line, NowStore } from './now';

export type Connect = (options: { session: Session; now: NowStore; form: Form; onError: (error: unknown) => void }) => Promise<Line>;

/** Opens the line to the old computer once, when somebody really looks at the page. A page in the background starts no computer. */
export function useLine(connect: Connect | null, session: Session, now: NowStore, form: Form) {
  const opened = useRef<Promise<Line>>(undefined);
  const line = useCallback(() => {
    if (!connect) return Promise.reject(Error('There is no old computer to talk to'));
    return (opened.current ??= connect({ session, now, form, onError: (error) => console.warn(error) }));
  }, [connect, session, now, form]);

  useEffect(() => {
    if (!connect) return;
    const look = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', look);
      line().catch((error: unknown) => { opened.current = undefined; console.error(error); now.set({ link: 'lost' }); });
    };
    document.addEventListener('visibilitychange', look);
    look();
    return () => {
      document.removeEventListener('visibilitychange', look);
      void opened.current?.then((l) => l.close());
      opened.current = undefined;
    };
  }, [connect, line, now]);
  return line;
}
