import { createRoot } from 'react-dom/client';
import { addresses, openSession } from '../session';
import { loadWords } from '../words';
import { takeInvitation } from './invitation';
import { Join } from './Join';
import '../side/side.css';

// First of all, before anything can fail or wait.
let invitation = takeInvitation();

// The checks of the contract may not make code from text. main.tsx says the same.
Object.assign(globalThis, { __zod_globalConfig: { jitless: true } });

const where = import.meta.env.MODE === 'pages' ? null : addresses(import.meta.env, location.origin);
// Even the code that talks to the shop is only loaded after the tap.
const ask = where && (async (token: string) => {
  const { backend } = await import('../phone/backend');
  return backend({ url: where.url, publishableKey: where.key, gate: where.gate }).joinGuestShop(token);
});

const root = createRoot(document.getElementById('root')!);
const session = openSession();
let visit = 0;
void loadWords().then((words) => {
  words.apply();
  const show = () => root.render(<Join key={visit} words={words} invitation={invitation} session={session} ask={ask} onIn={() => location.replace(import.meta.env.BASE_URL)} />);
  show();
  // Another invitation, opened in the same tab, changes only the part after #. The page does not load again.
  window.addEventListener('hashchange', () => { if (location.hash.length > 1) { invitation = takeInvitation(); visit++; show(); } });
});
