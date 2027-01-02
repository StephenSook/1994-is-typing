import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { practising } from '../../app/now';
import { Careful } from '../../phone/view/Careful';
import { useWords } from '../../words/use';
import { Question } from '../Question';
import type { DeskState } from '../types';
import { useSeen } from '../useSeen';
import { whyEmpty } from '../whatNow';
import { canUndo, open, stateOf } from './asked';
import { Differences } from './Differences';
import { compare, momentsOf, type Moment } from './moments';
import { boxesFor, may, ROLE } from './rights';
import { wishSaid } from './said';
import { UndoEntry } from './UndoEntry';
import { useQuestion } from './useQuestion';
import { useSay } from './useSay';
import './history.css';

/** Some browsers cannot tell this themselves, so it is read from the styles. */
const isShown = (el: HTMLElement) => {
  for (let at: HTMLElement | null = el; at; at = at.parentElement) if (getComputedStyle(at).display === 'none') return false;
  return getComputedStyle(el).visibility !== 'hidden';
};

/** Every saved copy of the shop, what changed in it, and the ways back. It lies over the whole desk, and shows what the store holds now and nothing else. */
export default function History({ state, onClose }: { state: DeskState; onClose: () => void }) {
  const { now, form, act } = state;
  const { t, draftLabel } = useWords();
  const say = useSay();
  const self = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<number>();
  const [against, setAgainst] = useState<number>();
  const { q, waits, over, ask, leave } = useQuestion(now);
  // The button that opened it can be a new one by then. Its window is still there.
  useEffect(() => { const back = document.activeElement; self.current?.focus(); return () => { (back?.isConnected && back instanceof HTMLElement ? back : document.querySelector<HTMLElement>('#win-files, .sheet'))?.focus(); }; }, []);
  // A button that had the keyboard can go away with its entry. The keyboard stays in here.
  useEffect(() => { if (document.activeElement === document.body) self.current?.focus(); });

  const moments = momentsOf(now, form);
  const local = practising(now);
  const copy = (n: number) => say('copy', { n });
  const titleOf = (m: Moment) => boxesFor(form).map((f) => m.values[f.key]).find(Boolean);
  const who = (m: Moment) => (local ? t('practice') : m.device);

  const one = moments.find((m) => m.rev === picked) ?? moments[0];
  // Only from the newest book that this list shows.
  const back = !!one && one !== moments[0] && moments[0]!.rev === now.page?.headRev;
  // The state of the shop before the first entry that this page heard of is a moment too.
  const first = moments.at(-1)?.rev ?? 0;
  const others = [...moments.map((m) => m.rev), ...(first > 1 ? [first - 1] : [])].filter((rev) => rev !== one?.rev);
  const other = against !== undefined && others.includes(against) ? against : others.find((rev) => rev < one!.rev) ?? others[0];
  const wishes = (now.asks ?? []).filter((a) => a.q.kind !== 'cut').reverse();
  // The window under this one says it for the copies.
  useSeen(act, 'history', wishes.map((a) => a.id));
  const undoing = wishes.some((a) => a.q.kind === 'undo' && a.q.jobId === one?.jobId && ['asked', 'accepted'].includes(stateOf(a, now)));

  const keys = (e: KeyboardEvent) => {
    // The single keys of the desk sleep while this is open.
    e.stopPropagation();
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') onClose();
    if (e.key !== 'Tab') return;
    const all = [...self.current!.querySelectorAll<HTMLElement>('button, select, input:checked')].filter(isShown);
    const has = document.activeElement;
    if (e.shiftKey ? has === all[0] || has === self.current : has === all.at(-1)) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0])?.focus(); }
  };

  return createPortal(
    <div className="hist-over on-picture" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="hist" ref={self} role="dialog" aria-modal="true" aria-label={say('title')} tabIndex={-1} onKeyDown={keys}>
        <div className="hist-head"><h2>{say('title')}</h2>{draftLabel && <span>{draftLabel}</span>}<button type="button" onClick={onClose}>{t('buttonClose')}</button></div>
        {wishes.length > 0 && (
          <div className="hist-jobs" role="status">
            {wishes.map((a) => wishSaid(a, now, form, { t, say })).map(({ id, title, name, state: is, again }) => (
              <p key={id}>{title}{name && <>: <bdi>{name}</bdi></>}. <b>{is}</b>{again && act.lookAgain && <Careful what={`look ${id}`} onAnswer={() => act.lookAgain!(id)}>{say('again')}</Careful>}</p>
            ))}
          </div>
        )}
        {!one ? <p className="hist-none" role="status">{whyEmpty(state, 'filesEmpty', t)}</p> : (
          <div className="hist-in">
            <fieldset className="hist-list">
              <legend className="sr-only">{say('copies')}</legend>
              {moments.map((m) => (
                <label key={m.rev} data-picked={m === one || undefined}>
                  <input type="radio" name="moment" checked={m === one} onChange={() => { setPicked(m.rev); setAgainst(undefined); leave(); }} />
                  <b>{copy(m.rev)}</b>
                  <span className="hist-what">{say(m.kind)}{titleOf(m) && <>: <bdi>{titleOf(m)}</bdi></>}</span>
                  <span className="hist-who"><bdi>{who(m)}</bdi></span>
                </label>
              ))}
            </fieldset>
            <section className="hist-one" aria-labelledby="hist-one">
              <h3 id="hist-one">{copy(one.rev)}</h3>
              <p>{say(one.kind)}, <bdi>{who(one)}</bdi></p>
              {other !== undefined && (
                <>
                  <label className="hist-with">{say('compare')}
                    <select value={other} onChange={(e) => setAgainst(Number(e.target.value))}>
                      {others.map((rev) => <option key={rev} value={rev}>{copy(rev)}</option>)}
                    </select>
                  </label>
                  <Differences found={compare(moments, other, one.rev, form)} older={Math.min(other, one.rev)} newer={Math.max(other, one.rev)} form={form} say={say} />
                </>
              )}
              {over && <p className="hist-job" role="status">{say('moved')}</p>}
              <div className="hist-acts">
                {canUndo(now, one.jobId) && !undoing && <UndoEntry key={one.jobId} state={state} target={one.jobId} say={say} />}
                {act.restore && may(ROLE, 'restore') && one !== moments[0] && <button type="button" aria-disabled={!back} onClick={() => { if (back) ask(open(now, 'restore', String(one.rev), one.jobId)); }}>{t('buttonRestore')}</button>}
              </div>
            </section>
          </div>
        )}
        {q && <Question title={t('restoreAsk')} line={<>{copy(Number(q.target))}, <bdi>{q.device}</bdi>. {t('restoreHint')}</>} no={t('buttonKeep')} yes={t('buttonRestore')} waits={waits || !act.restore} onNo={leave} onYes={() => { leave(); act.restore?.(q); }} />}
      </div>
    </div>,
    document.querySelector('.desk') ?? document.body,
  );
}
