import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadWords } from '../words';
import { Page } from './Page';
import './setup.css';
import { loadSetupWords } from './words';

// Night follows the reader's own setting. The shop's dark colours hang on the lamp.
const dark = matchMedia('(prefers-color-scheme: dark)');
const lamp = () => { if (dark.matches) document.documentElement.dataset.lamp = 'off'; else delete document.documentElement.dataset.lamp; };
lamp();
dark.addEventListener('change', lamp);

void Promise.all([loadSetupWords(), loadWords()]).then(([words, site]) => {
  document.documentElement.lang = words.lang;
  document.documentElement.dir = words.dir;
  document.title = `${words.t('title')} 1994 Is Typing`;
  createRoot(document.getElementById('root')!).render(<StrictMode><Page words={words} draftWord={words.draft ? site.t('draft') : undefined} /></StrictMode>);
});
