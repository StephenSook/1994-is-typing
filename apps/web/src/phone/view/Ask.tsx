import { useEffect, useState, type KeyboardEvent } from 'react';
import type { Asks } from '../../app/now';
import { wordsOf } from '../../local/words';
import { useWords } from '../../words/use';
import { READ_FIRST, readFirst } from './readFirst';

/** It keeps its place, its words and the focus. Not in a style sheet, because the first page would have to know of another file. */
const QUIET = { background: '#eceff0', boxShadow: 'none', color: 'var(--muted)', cursor: 'default', transform: 'none' };

/** The practice copy found something that it did not type. Both books are kept until a person takes one of them. When nobody could look, there is
 *  only the last good book. It comes with the practice copy, so the first page does not carry it, and it needs no network when it is wanted. */
export function Ask({ phone }: { phone: Asks }) {
  const { t, lang } = useWords();
  const [, draw] = useState(0);
  const [first] = useState(() => readFirst());
  /** The question that is being answered now. */
  const [busy, setBusy] = useState<string>();
  const { question } = phone.now;
  const number = question?.number;
  // With other buttons it is another question to the eye.
  const what = question && `${question.number} ${question.kept} ${question.usable}`;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const again = () => draw((n) => n + 1);
    const wait = (ms: number) => { timer = setTimeout(() => { if (!first.ripe()) wait(20); again(); }, ms); };
    // Nobody reads a page that is not in front.
    const look = () => {
      clearTimeout(timer);
      const seen = document.visibilityState === 'visible';
      first.shows(seen ? what : undefined);
      if (seen && what) wait(READ_FIRST);
      again();
    };
    document.addEventListener('visibilitychange', look);
    look();
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', look); };
  }, [first, what]);

  if (!question || number === undefined) return null;
  const quiet = busy === number || !first.ripe();
  const button = (label: string, book: 'found' | 'last', main: boolean) => (
    // Not `disabled`: that would throw the keyboard off the button.
    <button
      type="button" className={main ? 'ph-main' : 'ph-second'} aria-disabled={quiet} style={quiet ? QUIET : undefined}
      onPointerDown={() => first.begins()}
      onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') first.begins(e.repeat); }}
      onClick={() => {
        if (!first.answers() || busy === number) return;
        setBusy(number);
        void phone.run(async (line) => line.choose?.(book, number)).then(() => setBusy((now) => (now === number ? undefined : now)));
      }}
    >{label}</button>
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
