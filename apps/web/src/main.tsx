import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { atRest, openNow } from './app/now';
import type { Connect } from './app/useLine';
import { addresses, openSession } from './session';
import { loadWords } from './words';

declare const __COMMIT__: string;

const root = document.getElementById('root');
if (root) {
  document.documentElement.dataset.commit = __COMMIT__;
  const where = addresses(import.meta.env, location.href);
  const session = openSession();
  const store = openNow(atRest(!!where, session.mine(), session.waiting().length));
  const connect: Connect | null = where && ((options) => import('./app/line').then(({ openLine }) => openLine({ ...options, addresses: where })));
  void loadWords().then((words) => createRoot(root).render(<App session={session} store={store} connect={connect} words={words} />));
}
