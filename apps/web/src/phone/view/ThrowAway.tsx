import { useState } from 'react';
import { useWords } from '../../words/use';
import { Careful } from './Careful';

/** For an entry that no shop has. It holds a customer's name, and other people may use this browser too. It asks once, because nothing brings it back. */
export function ThrowAway({ onYes }: { onYes: () => Promise<void> }) {
  const { t } = useWords();
  const [asked, setAsked] = useState<boolean | 'soon'>(false);
  if (!asked) return <button type="button" className="ph-quiet" onClick={() => setAsked(true)}>{t('buttonThrowAway')}</button>;
  return (
    <div className="answer-pair" role="group" aria-label={t('buttonThrowAway')}>
      <button type="button" className="ph-second" autoFocus onClick={() => setAsked(false)}>{t('buttonKeep')}</button>
      <Careful what="throw away" className="ph-second" busy={asked === 'soon'} onAnswer={() => { setAsked('soon'); void onYes().then(() => setAsked(false)); }}>{t('buttonThrowAway')}</Careful>
    </div>
  );
}
