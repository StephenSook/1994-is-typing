import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadWords } from '../words';
import './learn.css';
import { Page } from './Page';
import { howMany, Session } from './session';
import { loadLearnWords } from './words';

// Night follows the reader's own setting. The shop's dark colours hang on the lamp.
const dark = matchMedia('(prefers-color-scheme: dark)');
const lamp = () => { if (dark.matches) document.documentElement.dataset.lamp = 'off'; else delete document.documentElement.dataset.lamp; };
lamp();
dark.addEventListener('change', lamp);

// One copy leaves about 1.1 GB in use in Safari's engine, and a run of several copies took 3.3 to 3.7 GB there (docs/learner.md). That can end
// every page of a phone. So on a device that is worked with a finger nothing starts, and the page says why.
const small = matchMedia('(pointer: coarse)').matches;
const session = new Session(howMany(navigator.hardwareConcurrency || 4, innerWidth));
document.addEventListener('visibilitychange', () => { session.hide(document.hidden); });
addEventListener('pagehide', () => { session.end(); });
// Back from the browser's memory of pages: the copies are gone, so it starts again.
addEventListener('pageshow', (e) => { if (e.persisted && !small) session.start(); });
if (!small) session.start();

void Promise.all([loadLearnWords(), loadWords()]).then(([words, site]) => {
  document.documentElement.lang = words.lang;
  document.documentElement.dir = words.dir;
  document.title = `${words.t('title')}. 1994 Is Typing`;
  createRoot(document.getElementById('root')!).render(<StrictMode><Page session={session} words={words} small={small} draftWord={words.draft ? site.t('draft') : undefined} /></StrictMode>);
});
