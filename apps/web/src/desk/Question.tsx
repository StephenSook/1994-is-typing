import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useWords } from '../words/use';

/** Until the question is answered nothing else on the page can be pressed or reached. Gives back what opens it again. */
function holdTheRest(question: HTMLElement): () => void {
  const held: Element[] = [];
  for (let on: Element = question; on.parentElement && on !== document.body; on = on.parentElement) {
    for (const other of on.parentElement.children) if (other !== on && !other.hasAttribute('inert')) { other.setAttribute('inert', ''); held.push(other); }
  }
  return () => { for (const one of held) one.removeAttribute('inert'); };
}

/** Asks before something that cannot be taken back at once. The quiet answer has the keyboard first. */
export function Question({ title, line, no, yes, onNo, onYes }: { title: string; line: ReactNode; no: string; yes: string; onNo: () => void; onYes: () => void }) {
  const self = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement;
    const free = holdTheRest(self.current!);
    first.current?.focus();
    return () => { free(); if (back instanceof HTMLElement) back.focus(); };
  }, []);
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
      <div><button type="button" ref={first} onClick={onNo}>{no}</button><button type="button" onClick={onYes}>{yes}</button></div>
    </div>
  );
}

export function ForgetQuestion({ unsent, onNo, onYes }: { unsent: string; onNo: () => void; onYes: () => void }) {
  const { t } = useWords();
  const line = <>{t('forgetHint')}{unsent && <strong>{unsent}</strong>}</>;
  return <Question title={t('forgetAsk')} line={line} no={t('buttonKeep')} yes={t('buttonForget')} onNo={onNo} onYes={onYes} />;
}

export function PowerQuestion({ onNo, onYes }: { onNo: () => void; onYes: () => void }) {
  const { t } = useWords();
  return <Question title={t('confirmCut')} line={t('confirmHint')} no={t('buttonLeave')} yes={t('buttonCut')} onNo={onNo} onYes={onYes} />;
}
