import { useState } from 'react';
import type { PhoneModel } from '../app/usePhone';
import { settled } from '../app/now';
import { useWords } from '../words/use';
import type { ExtraWords } from './words';
import './more.css';

type Parts = { Sheet: typeof import('./Sheet').Sheet; words: ExtraWords };

/** One quiet button under an entry that is over. Everything behind it is loaded at the tap. */
export function More({ phone }: { phone: PhoneModel }) {
  const { t, lang } = useWords();
  const [parts, setParts] = useState<Parts>();
  const [state, setState] = useState<'busy' | 'failed'>();
  if (phone.sample || !phone.entry || !settled(phone.job)) return null;
  // Not switched off while it loads: a button that is off loses the focus, and the sheet gives it back here.
  const open = () => {
    if (state === 'busy') return;
    setState('busy');
    void Promise.all([import('./Sheet'), import('./words').then((m) => m.loadExtraWords(lang))])
      .then(([{ Sheet }, words]) => { setParts({ Sheet, words }); setState(undefined); }, (error: unknown) => { console.warn(error); setState('failed'); });
  };
  return (
    <>
      <button type="button" className="ph-quiet x-more" aria-haspopup="dialog" aria-busy={state === 'busy'} onClick={open}>{t('buttonMore')}</button>
      {state === 'failed' && <p className="answer-line x-failed" role="alert">{t('didNotWork')}</p>}
      {parts && <parts.Sheet phone={phone} words={parts.words} onClose={() => setParts(undefined)} />}
    </>
  );
}
