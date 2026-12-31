import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Now } from '../../app/now';
import { useWords } from '../../words/use';
import { entryFor, MOMENTS, type When } from '../power';
import { WHENS } from './Aftermath';
import { useSay } from './useSay';
import './history.css';

/** Asks before the power is cut, and when. A moment in the life of an entry can only be chosen while there is such an entry. */
export default function CutQuestion({ now, onNo, onYes }: { now: Now; onNo: () => void; onYes: (when: When, jobId?: string) => void }) {
  const { t } = useWords();
  const say = useSay();
  const self = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const [wanted, setWanted] = useState<When>('now');
  useEffect(() => { const back = document.activeElement; first.current?.focus(); return () => { if (back instanceof HTMLElement) back.focus(); }; }, []);
  const free = (when: When) => when === 'now' || !!entryFor(when, now);
  // The entry can go past the chosen moment while the person thinks.
  const when = free(wanted) ? wanted : 'now';
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onNo(); }
    if (e.key !== 'Tab') return;
    const all = [...self.current!.querySelectorAll<HTMLElement>('input:checked, button')];
    e.preventDefault();
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + (e.shiftKey ? all.length - 1 : 1)) % all.length]?.focus();
  };
  return (
    <div className="ask on-picture" ref={self} role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-line" onKeyDown={keys}>
      <h2 id="ask-title">{t('confirmCut')}</h2>
      <p id="ask-line">{t('confirmHint')}</p>
      <fieldset className="cut-when">
        <legend className="sr-only">{say('when')}</legend>
        {MOMENTS.map((m) => <label key={m} data-off={!free(m) || undefined}><input type="radio" name="when" checked={m === when} disabled={!free(m)} onChange={() => setWanted(m)} />{say(WHENS[m])}</label>)}
        {MOMENTS.some((m) => !free(m)) && <small>{say('needsEntry')}</small>}
      </fieldset>
      <div><button type="button" ref={first} onClick={onNo}>{t('buttonLeave')}</button><button type="button" onClick={() => onYes(when, entryFor(when, now))}>{t('buttonCut')}</button></div>
    </div>
  );
}
