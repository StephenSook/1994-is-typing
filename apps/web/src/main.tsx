import { createRoot } from 'react-dom/client';
import { atRest, openNow } from './app/now';
import type { Connect, Practise } from './app/useLine';
import { Visit } from './app/Visit';
import { addresses, openSession } from './session';
import { loadWords } from './words';

declare const __COMMIT__: string;

const root = document.getElementById('root');
if (root) {
  document.documentElement.dataset.commit = __COMMIT__;
  const where = addresses(import.meta.env, location.href);
  const begin = () => {
    const session = openSession();
    return { session, store: openNow(atRest(!!where, session.mine(), session.waiting().length)) };
  };
  const connect: Connect | null = where && ((options) => import('./app/line').then(({ openLine }) => openLine({ ...options, addresses: where })));
  const practise: Practise = (options) => import('./app/practiceLine').then(({ openPracticeLine }) => openPracticeLine(options));
  void loadWords().then((words) => createRoot(root).render(<Visit begin={begin} connect={connect} practise={practise} words={words} />));
}
