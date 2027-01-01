import { useCallback, useEffect, useState } from 'react';
import type { Session } from '../session';
import type { Said } from '../words/use';
import { App } from './App';
import type { NowStore } from './now';
import type { Connect, Practise } from './useLine';

interface Props {
  /** A new visit: what this browser kept, and an empty page. */
  begin: () => { session: Session; store: NowStore };
  connect: Connect | null;
  practise: Practise;
  words: Said;
}

/** One visitor after the other in the same browser. "Forget everything" ends a visit, and the next one has a new id and an empty page. */
export function Visit({ begin, words: first, ...rest }: Props) {
  const [visit, setVisit] = useState(() => ({ ...begin(), n: 0 }));
  // The language stays until the page is closed, so the person can read what happened.
  const [words, setWords] = useState(first);
  const { session, store, n } = visit;

  const next = useCallback(() => setVisit({ ...begin(), n: n + 1 }), [begin, n]);
  const forget = useCallback(async () => {
    // First of all, so that nothing is half gone when it does not come.
    const { forgetBrowser } = await import('../phone/view/later');
    const databases = session.end();
    await forgetBrowser(databases);
    next();
  }, [session, next]);

  // Somebody did it in another tab. This one must not keep it in its memory, or write it back.
  useEffect(() => {
    const emptied = (e: StorageEvent) => { if (e.key === null) { session.end(); next(); } };
    window.addEventListener('storage', emptied);
    return () => window.removeEventListener('storage', emptied);
  }, [session, next]);

  return <App key={n} {...rest} session={session} store={store} words={words} onWords={setWords} forgotten={n > 0} onForget={forget} />;
}
