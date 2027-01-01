import { useState } from 'react';
import type { Asks } from '../../app/now';
import { wordsOf } from '../../local/words';
import { useWords } from '../../words/use';

/** The practice copy found something that it did not type. Both books are kept until a person takes one of them. When nobody could look, there is
 *  only the last good book. It comes with the practice copy, so the first page does not carry it, and it needs no network when it is wanted. */
export function Ask({ phone }: { phone: Asks }) {
  const { t, lang } = useWords();
  const [, again] = useState(0);
  /** The question that is being answered now. Its buttons are quiet, so a second tap cannot meet the next question. */
  const [busy, setBusy] = useState<string>();
  const { question } = phone.now;
  if (!question) return null;
  const { number } = question;
  const quiet = busy === number;
  const choose = (book: 'found' | 'last') => {
    setBusy(number);
    void phone.run(async (line) => line.choose?.(book, number)).then(() => setBusy((now) => (now === number ? undefined : now)));
  };
  const last = () => choose('last');
  if (!question.kept) return <button type="button" className="ph-main" disabled={quiet} onClick={last}>{t('buttonRetry')}</button>;
  return (
    <div className="undo" role="group" aria-label={t('restoreAsk')}>
      <p className="undo-ask">{t('restoreAsk')}</p>
      <p className="answer-line">{wordsOf(lang, () => again((n) => n + 1)).hint}</p>
      <div className="answer-pair">
        {question.usable && <button type="button" className="ph-main" disabled={quiet} onClick={() => choose('found')}>{t('buttonKeep')}</button>}
        <button type="button" className="ph-second" disabled={quiet} onClick={last}>{t('buttonRestore')}</button>
      </div>
    </div>
  );
}
