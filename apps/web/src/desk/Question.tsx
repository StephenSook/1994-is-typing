import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Careful } from '../phone/view/Careful';
import { useWords } from '../words/use';

/** Asks before something that cannot be taken back at once. The quiet answer has the keyboard first. `about`: what can change while it stands. */
export function Question({ title, about, line, no, yes, waits, onNo, onYes }: { title: string; about?: string; line: ReactNode; no: string; yes: string; /** A yes cannot go out now. */ waits?: boolean; onNo: () => void; onYes: () => void }) {
  const self = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { const back = document.activeElement; first.current?.focus(); return () => { if (back instanceof HTMLElement) back.focus(); }; }, []);
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onNo(); }
    if (e.key !== 'Tab') return;
    // The keyboard stays with the question until it is answered.
    e.preventDefault();
    const [a, b] = [...self.current!.querySelectorAll('button')];
    (document.activeElement === a ? b : a)?.focus();
  };
  return (
    <div className="ask on-picture" ref={self} role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-line" onKeyDown={keys}>
      <h2 id="ask-title">{title}</h2>
      <p id="ask-line">{line}</p>
      <div><button type="button" ref={first} onClick={onNo}>{no}</button><Careful what={`${title} ${about}`} busy={waits} onAnswer={onYes}>{yes}</Careful></div>
    </div>
  );
}

export function ForgetQuestion({ unsent, onNo, onYes }: { unsent: string; onNo: () => void; onYes: () => void }) {
  const { t } = useWords();
  const line = <>{t('forgetHint')}{unsent && <strong>{unsent}</strong>}</>;
  return <Question title={t('forgetAsk')} about={unsent} line={line} no={t('buttonKeep')} yes={t('buttonForget')} onNo={onNo} onYes={onYes} />;
}

export function PowerQuestion({ empty, waits, onNo, onYes }: { /** No entry is in the computer or in its line. */ empty: boolean; waits: boolean; onNo: () => void; onYes: () => void }) {
  const { t } = useWords();
  return <Question title={t('confirmCut')} line={t(empty ? 'nothing' : 'confirmHint')} no={t('buttonLeave')} yes={t('buttonCut')} waits={waits} onNo={onNo} onYes={onYes} />;
}
