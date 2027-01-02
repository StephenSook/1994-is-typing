import { useEffect, useRef, useState } from 'react';
import type { PhoneModel } from '../../app/usePhone';
import { unsentWords } from '../left';
import { useWords } from '../../words/use';
import { Careful } from './Careful';

/** For a phone or a computer that other people use too. It says what goes, and asks once. */
export function Forget({ phone }: { phone: PhoneModel }) {
  const { t } = useWords();
  const [asked, setAsked] = useState<boolean | 'soon'>(false);
  const unsent = unsentWords(phone.unsent(), t);
  const open = useRef<HTMLButtonElement>(null);
  const back = useRef(false);
  useEffect(() => { if (!asked && back.current) open.current?.focus(); }, [asked]);
  if (!asked) return <button type="button" className="ph-quiet forget" ref={open} onClick={() => setAsked(true)}>{t('forget')}</button>;
  return (
    <div className="undo forget-ask" role="group" aria-label={t('forgetAsk')}>
      <p className="undo-ask">{t('forgetAsk')}</p>
      <p className="answer-line">{t('forgetHint')}</p>
      {unsent && <p className="forget-lost">{unsent}</p>}
      <div className="answer-pair">
        <button type="button" className="ph-second" autoFocus onClick={() => { back.current = true; setAsked(false); }}>{t('buttonKeep')}</button>
        <Careful what={`forget ${phone.unsent}`} className="ph-second" busy={asked === 'soon'} onAnswer={() => { setAsked('soon'); void phone.forget().then(() => setAsked(false)); }}>{t('buttonForget')}</Careful>
      </div>
    </div>
  );
}
