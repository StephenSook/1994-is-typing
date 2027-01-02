import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadPack, loadWords, wordsFor } from '../words';
import '../words/rest';
import { Guarded } from './Guarded';
import './setup.css';
import { loadSetupWords, say } from './words';
import { en } from './words/en';

// Night follows the reader's own setting. The shop's dark colours hang on the lamp.
const dark = matchMedia('(prefers-color-scheme: dark)');
const lamp = () => { if (dark.matches) document.documentElement.dataset.lamp = 'off'; else delete document.documentElement.dataset.lamp; };
lamp();
dark.addEventListener('change', lamp);

/** A page in English is better than no page, when the words of another language do not come. English is always here. */
const words = Promise.all([loadSetupWords(), loadWords()]).then(([own, site]) => ({ words: own, site, draftWord: own.draft ? site.t('draft') : undefined }), async () => ({ words: say('en', en), site: wordsFor(await loadPack('en')), draftWord: undefined }));

/** All parts of our fonts, now. The browser fetches a part when its first letter shows, and then the answer on the sheet, or a chosen country,
    could be read off the requests. */
const fonts = () => { if ('fonts' in document) document.fonts.forEach((font) => { font.load().catch(() => { /* the font of the computer is good too */ }); }); };
if (document.readyState === 'complete') fonts(); else addEventListener('load', fonts);

void words.then(({ words, site, draftWord }) => {
  document.documentElement.lang = words.lang;
  document.documentElement.dir = words.dir;
  document.title = `${words.t('title')} 1994 Is Typing`;
  createRoot(document.getElementById('root')!).render(<StrictMode><Guarded words={words} site={site} draftWord={draftWord} /></StrictMode>);
});
