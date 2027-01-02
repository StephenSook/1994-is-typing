import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { OrBroke } from '../app/Broke';
import { loadWords } from '../words';
import '../words/rest';
import './learn.css';
import { Page } from './Page';
import { howMany, Session } from './session';
import { loadLearnWords } from './words';

// Night follows the reader's own setting. The shop's dark colours hang on the lamp.
const dark = matchMedia('(prefers-color-scheme: dark)');
const lamp = () => { if (dark.matches) document.documentElement.dataset.lamp = 'off'; else delete document.documentElement.dataset.lamp; };
lamp();
dark.addEventListener('change', lamp);

const session = new Session(howMany(navigator.hardwareConcurrency || 4, innerWidth));
document.addEventListener('visibilitychange', () => { session.hide(document.hidden); });
addEventListener('pagehide', () => { session.end(); });
// Back from the browser's memory of pages: the copies are gone, so it starts again.
addEventListener('pageshow', (e) => { if (e.persisted) session.start(); });
session.start();

void Promise.all([loadLearnWords(), loadWords()]).then(([words, site]) => {
  document.documentElement.lang = words.lang;
  document.documentElement.dir = words.dir;
  document.title = `${words.t('title')}. 1994 Is Typing`;
  createRoot(document.getElementById('root')!).render(<StrictMode>
    {/* Nobody would see what the old computers still do, so the run ends with the page. */}
    <OrBroke look="broke" t={site.t} first={words.t('notLearned')} keep={() => { session.end(); return true; }}><Page session={session} words={words} draftWord={words.draft ? site.t('draft') : undefined} /></OrBroke>
  </StrictMode>);
});
