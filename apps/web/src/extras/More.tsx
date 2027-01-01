import { useEffect, useState } from 'react';
import { settled } from '../app/now';
import type { PhoneModel } from '../app/usePhone';
import type { Language } from '../words';
import { useWords } from '../words/use';
import type { ExtraWords } from './words';
import './more.css';

type Parts = { Sheet: typeof import('./Sheet').Sheet; words: ExtraWords };

const load = (lang: Language) => Promise.all([import('./Sheet'), import('./words').then((m) => m.loadExtraWords(lang))]);

/** One quiet button under an entry that is over. What is behind it comes when the browser has nothing else to do, so that it opens without a network too. */
export function More({ phone }: { phone: PhoneModel }) {
  const { t, lang } = useWords();
  const [parts, setParts] = useState<Parts>();
  const [state, setState] = useState<'busy' | 'failed'>();
  const over = !phone.sample && !!phone.entry && settled(phone.job);
  // What does not come now comes at the tap, and that one says when it fails. Safari has no idle time to ask for.
  useEffect(() => { if (over) (window.requestIdleCallback ?? setTimeout)(() => void load(lang).catch(() => undefined)); }, [over, lang]);
  if (!over) return null;
  // Not switched off while it loads: a button that is off loses the focus, and the sheet gives it back here.
  const open = () => {
    if (state === 'busy') return;
    setState('busy');
    void load(lang).then(([{ Sheet }, words]) => { setParts({ Sheet, words }); setState(undefined); }, (error: unknown) => { console.warn(error); setState('failed'); });
  };
  return (
    <>
      <button type="button" className="ph-quiet x-more" aria-haspopup="dialog" aria-busy={state === 'busy'} onClick={open}>{t('buttonMore')}</button>
      {state === 'failed' && <p className="answer-line x-failed" role="alert">{t('didNotWork')}</p>}
      {parts && <parts.Sheet phone={phone} words={parts.words} onClose={() => setParts(undefined)} />}
    </>
  );
}
