import { useState } from 'react';
import type { Asks } from '../../app/now';
import { wordsOf } from '../../local/words';
import '../../words/rest';
import { useWords } from '../../words/use';
import { Careful } from './Careful';

/** The practice copy found something that it did not type. Both books are kept until a person takes one of them. When nobody could look, there is
 *  only the last good book. It comes with the practice copy, so the first page does not carry it, and it needs no network when it is wanted. */
export function Ask({ phone }: { phone: Asks }) {
  const { t, lang } = useWords();
  const [, draw] = useState(0);
  /** The question that is being answered now. */
  const [busy, setBusy] = useState<string>();
  const { question } = phone.now;
  if (!question) return null;
  const { number } = question;
  const button = (label: string, book: 'found' | 'last', main: boolean) => (
    // With other buttons it is another question to the eye.
    <Careful
      what={`${number} ${question.kept} ${question.usable}`} className={main ? 'ph-main' : 'ph-second'} busy={busy === number}
      onAnswer={() => {
        setBusy(number);
        void phone.run(async (line) => line.choose?.(book, number)).finally(() => setBusy((now) => (now === number ? undefined : now)));
      }}
    >{label}</Careful>
  );
  const words = wordsOf(lang, () => draw((n) => n + 1));
  if (!question.kept) return <><p className="answer-line">{words.unread}</p>{button(t('buttonRetry'), 'last', true)}</>;
  return (
    <div className="undo" role="group" aria-label={t('restoreAsk')}>
      <p className="undo-ask">{t('restoreAsk')}</p>
      <p className="answer-line">{words.hint}</p>
      <div className="answer-pair">
        {question.usable && button(t('buttonKeep'), 'found', true)}
        {button(t('buttonRestore'), 'last', false)}
      </div>
    </div>
  );
}
