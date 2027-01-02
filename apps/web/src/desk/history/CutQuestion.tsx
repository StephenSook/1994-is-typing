import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Form } from '@1994/contract';
import { jobOf, practising, type Now } from '../../app/now';
import { Careful } from '../../phone/view/Careful';
import { useWords } from '../../words/use';
import { typed, type Question as Asked, type When } from './asked';
import { became, WHENS } from './said';
import { useSay } from './useSay';
import './history.css';

const MOMENTS = Object.keys(WHENS) as When[];

/** What had the keyboard last, also when it is not on the page any more. The plain question stood here while this file was loading, and a person can be on its second answer. */
let last: Element | null = document.activeElement;
document.addEventListener('focusin', (e) => { last = e.target as Element; });

/** Asks before the power is cut, and when. A moment in the life of an entry can only be chosen while it is still ahead of that entry. */
export default function CutQuestion({ q, now, form, waits, onNo, onYes }: { /** None: something changed, and nothing can be said yes to. */ q?: Asked; now: Now; form: Form; waits: boolean; onNo: () => void; onYes: (q: Asked) => void }) {
  const { t } = useWords();
  const say = useSay();
  const self = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const [when, setWhen] = useState<When>('now');
  const onYesBefore = useRef(false);
  useLayoutEffect(() => { if (last && !last.isConnected && last.matches('.ask button:last-child')) onYesBefore.current = true; return () => { last = null; }; }, []);
  useEffect(() => { const back = document.activeElement; (onYesBefore.current ? [...self.current?.querySelectorAll('button') ?? []].at(-1) : first.current)?.focus(); return () => { if (back instanceof HTMLElement) back.focus(); }; }, []);
  // It ends under the finger of the person. So it keeps its size, and where the yes was nothing is: a tap that comes now must not go to the page behind it.
  const ended = !q;
  useEffect(() => { if (ended) first.current?.focus(); }, [ended]);
  // Whoever was too late for the cut reads how far the entry is. Of another shop nothing is said.
  const [asked, setAsked] = useState(q);
  if (q && q !== asked) setAsked(q);
  const { jobId } = asked ?? {};
  const late = !q && jobId !== undefined && asked!.shopId === (now.shopId ?? now.page?.shopId) && asked!.gone === now.gone && jobOf(now, jobId) ? became(now, form, jobId, { t, say }) : undefined;
  const job = q?.jobId === undefined ? undefined : jobOf(now, q.jobId);
  const free = (m: When) => (!!q && m === 'now') || (!!job && typed(job.kind) && (m === 'before_copy' || job.state !== 'checking'));
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onNo(); }
    if (e.key !== 'Tab') return;
    const all = [...self.current!.querySelectorAll<HTMLElement>('input:checked:enabled, button')];
    e.preventDefault();
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + (e.shiftKey ? all.length - 1 : 1)) % all.length]?.focus();
  };
  return (
    <div className="ask on-picture" ref={self} role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-line" onKeyDown={keys}>
      <h2 id="ask-title">{t('confirmCut')}</h2>
      <p id="ask-line" aria-live="polite">{q ? t(q.jobId === undefined ? 'nothing' : 'confirmHint') : say('moved')}{late && <> {late.name && <><bdi>{late.name}</bdi>: </>}{late.state}</>}</p>
      {/* The practice copy knows one moment. */}
      {!practising(now) && (
        <fieldset className="cut-when">
          <legend className="sr-only">{say('when')}</legend>
          {MOMENTS.map((m) => <label key={m} data-off={!free(m) || undefined}><input type="radio" name="when" checked={m === when} disabled={!free(m)} onChange={() => setWhen(m)} />{say(WHENS[m])}</label>)}
          {q && !free('typing') && <small>{say('needsEntry')}</small>}
        </fieldset>
      )}
      <div><button type="button" ref={first} onClick={onNo}>{t(q ? 'buttonLeave' : 'buttonClose')}</button>{q ? <Careful what={when} busy={waits} onAnswer={() => onYes({ ...q, target: when })}>{t('buttonCut')}</Careful> : <span className="cut-gone" />}</div>
    </div>
  );
}
