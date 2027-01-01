import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadWords } from '../words';
import { Page } from './Page';
import './setup.css';
import { loadSetupWords, say } from './words';
import { en } from './words/en';

// Night follows the reader's own setting. The shop's dark colours hang on the lamp.
const dark = matchMedia('(prefers-color-scheme: dark)');
const lamp = () => { if (dark.matches) document.documentElement.dataset.lamp = 'off'; else delete document.documentElement.dataset.lamp; };
lamp();
dark.addEventListener('change', lamp);

/** A page in English is better than no page, when the words of another language do not come. English is always here. */
const words = Promise.all([loadSetupWords(), loadWords()]).then(([own, site]) => ({ words: own, draftWord: own.draft ? site.t('draft') : undefined }), () => ({ words: say('en', en), draftWord: undefined }));

void words.then(({ words, draftWord }) => {
  document.documentElement.lang = words.lang;
  document.documentElement.dir = words.dir;
  document.title = `${words.t('title')} 1994 Is Typing`;
  createRoot(document.getElementById('root')!).render(<StrictMode><Page words={words} draftWord={draftWord} /></StrictMode>);
});
