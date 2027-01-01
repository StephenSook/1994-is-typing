import type { Asks } from '../../app/now';
import { useWords } from '../../words/use';

/** The practice copy found something that it did not type. Both books are kept until a person takes one of them. When nobody could look, there is
 *  only the last good book. It comes with the practice copy, so the first page does not carry it, and it needs no network when it is wanted. */
export function Ask({ phone }: { phone: Asks }) {
  const { t } = useWords();
  const choose = (book: 'found' | 'last') => void phone.run(async (line) => line.choose?.(book));
  const last = () => choose('last');
  if (!phone.question?.kept) return <button type="button" className="ph-main" onClick={last}>{t('buttonRetry')}</button>;
  return (
    <div className="undo" role="group" aria-label={t('restoreAsk')}>
      <p className="undo-ask">{t('restoreAsk')}</p>
      <p className="answer-line">{t('restoreHint')}</p>
      <div className="answer-pair">
        {phone.question.usable && <button type="button" className="ph-main" onClick={() => choose('found')}>{t('buttonKeep')}</button>}
        <button type="button" className="ph-second" onClick={last}>{t('buttonRestore')}</button>
      </div>
    </div>
  );
}
