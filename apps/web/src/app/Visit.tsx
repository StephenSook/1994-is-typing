import { useCallback, useEffect, useState } from 'react';
import { laterParts } from '../phone/view/useLater';
import type { Session } from '../session';
import { loadWords } from '../words';
import type { Said } from '../words/use';
import { App } from './App';
import { OrBroke } from './Broke';
import type { NowStore } from './now';
import { alone, type OneTab } from './oneTab';
import { forgetTyped, typed } from './tabStore';
import type { Connect, Practise } from './useLine';

interface Props {
  /** A new visit: what this browser kept, and an empty page. */
  begin: () => { session: Session; store: NowStore };
  connect: Connect | null;
  practise: Practise;
  tab?: OneTab;
  words: Said;
  /** The words of the person's own language did not come. */
  missed?: boolean;
}

/** One visitor after the other in the same browser. "Forget everything" ends a visit, and the next one has a new id and an empty page. */
export function Visit({ begin, words: first, missed: atFirst = false, tab = alone, ...rest }: Props) {
  const [visit, setVisit] = useState(() => ({ ...begin(), n: 0 }));
  // The language stays until the page is closed, so the person can read what happened.
  const [words, setWords] = useState(first);
  const [missed, setMissed] = useState(atFirst);
  const wordsAgain = useCallback(() => loadWords().then((own) => { setWords(own); setMissed(false); }), []);
  useEffect(() => {
    if (!missed) return;
    const again = () => void wordsAgain().catch(console.warn);
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [missed, wordsAgain]);
  const { session, store, n } = visit;

  const next = useCallback(() => setVisit({ ...begin(), n: n + 1 }), [begin, n]);
  const forget = useCallback(async () => {
    // First of all, so that nothing is half gone when it does not come. It comes with the button that asks for it.
    const { forgetBrowser } = await laterParts();
    const databases = session.end();
    await forgetBrowser(databases);
    forgetTyped();
    next();
  }, [session, next]);

  // Somebody did it in another tab. This one must not keep it in its memory, or write it back.
  useEffect(() => {
    const emptied = (e: StorageEvent) => { if (e.key === null) { session.end(); forgetTyped(); next(); } };
    window.addEventListener('storage', emptied);
    return () => window.removeEventListener('storage', emptied);
  }, [session, next]);

  return <OrBroke key={n} t={words.t} keep={typed.keep}><App {...rest} tab={tab} session={session} store={store} words={words} onWords={(own) => { setWords(own); setMissed(false); }} wordsAgain={missed ? wordsAgain : undefined} forgotten={n > 0} onForget={forget} /></OrBroke>;
}
