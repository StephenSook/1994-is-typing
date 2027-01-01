import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Now } from '../../app/now';
import { useWords } from '../../words/use';
import { entryFor, MOMENTS, type When } from '../power';
import { WHENS } from './Aftermath';
import { useSay } from './useSay';
import './history.css';

/** Asks before the power is cut, and when. A moment in the life of an entry can only be chosen while there is such an entry. */
export default function CutQuestion({ now, waits, onNo, onYes }: { now: Now; /** The computer cannot be reached now. */ waits: boolean; onNo: () => void; onYes: (when: When, jobId?: string) => void }) {
  const { t } = useWords();
  const say = useSay();
  const self = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const [wanted, setWanted] = useState<{ when: When; jobId?: string } | undefined>({ when: 'now' });
  useEffect(() => { const back = document.activeElement; first.current?.focus(); return () => { if (back instanceof HTMLElement) back.focus(); }; }, []);
  const free = (when: When) => when === 'now' || !!entryFor(when, now);
  // The entry can go past the chosen moment while the person thinks. Then nothing is chosen, and the person says it again.
  const counts = !wanted || entryFor(wanted.when, now) === wanted.jobId;
  if (!counts) setWanted(undefined);
  const chosen = counts ? wanted : undefined;
  const cut = () => { if (waits) return; if (chosen) onYes(chosen.when, chosen.jobId); else self.current?.querySelector<HTMLElement>('input:enabled')?.focus(); };
  // A moment that had the keyboard can be over. The keyboard stays with the question.
  useEffect(() => { if (document.activeElement === document.body) first.current?.focus(); });
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onNo(); }
    if (e.key !== 'Tab') return;
    const all = [...self.current!.querySelectorAll<HTMLElement>(chosen ? 'input:checked, button' : 'input:enabled, button')];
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
        <p role="status">{!chosen && say('when')}</p>
        {MOMENTS.map((m) => <label key={m} data-off={!free(m) || undefined}><input type="radio" name="when" checked={m === chosen?.when} disabled={!free(m)} onChange={() => setWanted({ when: m, jobId: entryFor(m, now) })} />{say(WHENS[m])}</label>)}
        {MOMENTS.some((m) => !free(m)) && <small>{say('needsEntry')}</small>}
      </fieldset>
      <div><button type="button" ref={first} onClick={onNo}>{t('buttonLeave')}</button><button type="button" aria-disabled={!chosen || waits} onClick={cut}>{t('buttonCut')}</button></div>
    </div>
  );
}
