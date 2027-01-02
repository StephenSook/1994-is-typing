import { createRoot } from 'react-dom/client';
import { atRest, openNow } from './app/now';
import { oneTab } from './app/oneTab';
import type { Connect, Practise } from './app/useLine';
import { Visit } from './app/Visit';
import { addresses, openSession } from './session';
import { loadWords } from './words';

declare const __COMMIT__: string;

// The checks of the contract may not make code from text: the policy of the page forbids it, and so does this switch of zod.
Object.assign(globalThis, { __zod_globalConfig: { jitless: true } });

const root = document.getElementById('root');
if (root) {
  document.documentElement.dataset.commit = __COMMIT__;
  const where = addresses(import.meta.env, location.href);
  const tab = oneTab();
  const begin = () => {
    const session = openSession(undefined, undefined, undefined, undefined, { over: false, may: tab.may });
    return { session, store: openNow(atRest(!!where, session.mine(), session.toGo())) };
  };
  const connect: Connect | null = where && ((options) => import('./app/connected').then(({ openLine }) => openLine({ ...options, addresses: where })));
  const practise: Practise = (options) => import('./app/practiceLine').then(({ openPracticeLine }) => openPracticeLine(options));
  // Without the words of this language the page opens in English, and asks for them again.
  let missed = false;
  void loadWords().catch((error: unknown) => { console.warn(error); missed = true; return loadWords('en'); })
    .then((words) => createRoot(root).render(<Visit tab={tab} begin={begin} connect={connect} practise={practise} words={words} missed={missed} />));
}
