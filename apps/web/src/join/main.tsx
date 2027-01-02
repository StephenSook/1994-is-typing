import { createRoot } from 'react-dom/client';
import { OrBroke } from '../app/Broke';
import { oneTab } from '../app/oneTab';
import { addresses, openSession } from '../session';
import { loadWords } from '../words';
import '../words/rest';
import { takeInvitation } from './invitation';
import { Join } from './Join';
import '../side/side.css';

// First of all, before anything can fail or wait.
let invitation = takeInvitation();

// The checks of the contract may not make code from text. main.tsx says the same.
Object.assign(globalThis, { __zod_globalConfig: { jitless: true } });

const where = addresses(import.meta.env, location.origin);
// Even the code that talks to the shop is only loaded after the tap.
const ask = where && (async (token: string) => {
  const { backend } = await import('../phone/backend');
  return backend({ url: where.url, publishableKey: where.key, gate: where.gate }).joinGuestShop(token);
});

const root = createRoot(document.getElementById('root')!);
const tab = oneTab();
const session = openSession(undefined, undefined, undefined, undefined, { over: false, may: tab.may });
const begin = () => new Promise<boolean>((done) => { tab.watch((works) => { if (works) done(session.room()); }); tab.take(); });
let visit = 0;
void loadWords().then((words) => {
  words.apply();
  const show = () => root.render(<OrBroke key={visit} look="side-broke" t={words.t} again={again}><Join words={words} invitation={invitation} session={session} begin={begin} ask={ask} onIn={() => location.replace('/')} /></OrBroke>);
  // Drawn again, not loaded again: the invitation is only in this memory, and a new load would come without it.
  const again = () => { visit++; show(); };
  show();
  // Another invitation, opened in the same tab, changes only the part after #. The page does not load again.
  window.addEventListener('hashchange', () => { if (location.hash.length > 1) { invitation = takeInvitation(); visit++; show(); } });
});
