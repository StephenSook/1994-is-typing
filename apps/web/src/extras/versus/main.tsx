import { createRoot } from 'react-dom/client';
// It does nothing here, because this page has no #root. But so the build leaves the first page's scripts in one piece, and this page costs them no byte.
import '../../main';
import { loadWords } from '../../words';
import '../../words/rest';
import { WordsContext } from '../../words/use';
import { Page } from './Page';
import { openRuns } from './runs';
import './versus.css';
import { loadVersusWords } from './words';

// The checks of the contract may not make code from text. The first page says the same.
Object.assign(globalThis, { __zod_globalConfig: { jitless: true } });

const night = matchMedia('(prefers-color-scheme: dark)');
const lamp = () => { if (night.matches) document.documentElement.dataset.lamp = 'off'; else delete document.documentElement.dataset.lamp; };
lamp();
night.addEventListener('change', lamp);

/** ?series: 20 cards, one after another. */
const series = new URLSearchParams(location.search).has('series');
void (async () => {
  const site = await loadWords().catch(() => loadWords('en'));
  const words = await loadVersusWords(site.lang);
  site.apply();
  document.title = `${words.t('title')}. 1994 Is Typing`;
  // One tab has the series, from before its first card. The short wait is for a page that is being loaded again and has not let go yet.
  const mine = !series || await new Promise<boolean>((has) => {
    navigator.locks.request('1994:by-hand', { signal: AbortSignal.timeout(1500) }, () => { has(true); return new Promise<void>(() => undefined); }).catch(() => has(false));
  });
  const page = mine ? <Page words={words} runs={series ? openRuns() : undefined} /> : <div className="vs"><main><h1>{words.t('title')}</h1><p role="alert">{site.t('practiceElsewhere')}</p></main></div>;
  createRoot(document.getElementById('by-hand')!).render(<WordsContext value={site}>{page}</WordsContext>);
})();
