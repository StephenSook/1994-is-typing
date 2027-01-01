import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { jobOf, practising, stateOf } from '../../app/now';
import { useWords } from '../../words/use';
import { Question } from '../Question';
import type { DeskState } from '../types';
import { canUndo } from '../undo';
import { Differences } from './Differences';
import { useTimes } from './heard';
import { compare, momentsOf, type Moment } from './moments';
import { boxesFor, may, ROLE } from './rights';
import { UndoEntry } from './UndoEntry';
import { useAsked } from './useAsked';
import { useSay } from './useSay';
import './history.css';

/** Some browsers cannot tell this themselves, so it is read from the styles. */
const isShown = (el: HTMLElement) => {
  for (let at: HTMLElement | null = el; at; at = at.parentElement) if (getComputedStyle(at).display === 'none') return false;
  return getComputedStyle(el).visibility !== 'hidden';
};

/** Every saved copy of the shop, what changed in it, and the ways back. It lies over the whole desk. */
export default function History({ state, onClose }: { state: DeskState; onClose: () => void }) {
  const { t, date, draftLabel } = useWords();
  const say = useSay();
  const times = useTimes();
  const self = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<number>();
  const [against, setAgainst] = useState<number>();
  /** What this browser had asked for before the history was opened. */
  const [earlier] = useState(() => new Set(state.now.mine.map((m) => m.id)));
  // The button that opened it can be a new one by then. Its window is still there.
  useEffect(() => { const back = document.activeElement; self.current?.focus(); return () => { (back?.isConnected && back instanceof HTMLElement ? back : document.querySelector<HTMLElement>('#win-files, .sheet'))?.focus(); }; }, []);
  // A button that had the keyboard can go away with its entry. The keyboard stays in here.
  useEffect(() => { if (document.activeElement === document.body) self.current?.focus(); });

  const { now, form, act } = state;
  // After an undo or a power cut the page waits for a new picture of the shop. Until then the last list stays, and nothing jumps.
  const [known, setKnown] = useState(now);
  if (known !== now && now.page && !now.page.needSnapshot) setKnown(now);
  const moments = momentsOf(known, form);
  const local = practising(now);
  const copy = (n: number) => say('copy', { n });
  const titleOf = (m: Moment) => boxesFor(form).map((f) => m.values[f.key] ?? m.row?.was[f.key]).find(Boolean);
  const timeOf = (m: Moment) => { const at = times.get(m.jobId); return at === undefined ? undefined : date(new Date(at), { hour: '2-digit', minute: '2-digit' }); };
  const who = (m: Moment) => (local ? t('practice') : m.own ? say('you', { device: m.device }) : m.device);

  const one = moments.find((m) => m.rev === picked) ?? moments[0];
  const { asked, waits, over, head, ask, leave } = useAsked<string>(now, (jobId) => jobId === one?.jobId);
  // Only from the newest book that this list shows.
  const back = head !== undefined && head === moments[0]?.rev;
  // The state of the shop before the first entry that this page heard of is a moment too.
  const first = moments.at(-1)?.rev ?? 0;
  const others = [...moments.map((m) => m.rev), ...(first > 1 ? [first - 1] : [])].filter((rev) => rev !== one?.rev);
  const other = against !== undefined && others.includes(against) ? against : others.find((rev) => rev < one!.rev) ?? others[0];
  const wish = now.mine.find((m) => (m.kind === 'undo' || m.kind === 'restore') && !earlier.has(m.id));
  const job = wish && jobOf(now, wish.id);
  const went = job && stateOf(now, job);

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
        <div className="hist-in">
          <fieldset className="hist-list">
            <legend className="sr-only">{say('copies')}</legend>
            {moments.map((m) => (
              <label key={m.rev} data-picked={m === one || undefined}>
                <input type="radio" name="moment" checked={m === one} onChange={() => { setPicked(m.rev); setAgainst(undefined); }} />
                <b>{copy(m.rev)}</b><span>{timeOf(m)}</span>
                <span className="hist-what">{say(m.kind)}{titleOf(m) && <>: <bdi>{titleOf(m)}</bdi></>}</span>
                <span className="hist-who"><bdi>{who(m)}</bdi></span>
              </label>
            ))}
          </fieldset>
          {one && (
            <section className="hist-one" aria-labelledby="hist-one">
              <h3 id="hist-one">{copy(one.rev)}</h3>
              <p>{say(one.kind)}, <bdi>{who(one)}</bdi>, {timeOf(one) ?? say('noTime')}</p>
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
              {wish && went && <p className="hist-job" role="status">{say(wish.kind)}: {went === 'saved' ? t(wish.kind) : t(went)}</p>}
              {over && <p className="hist-job" role="status">{say('moved')}</p>}
              <div className="hist-acts">
                {canUndo(known, one.jobId) && jobOf(now, one.jobId)?.state !== 'undone' && <UndoEntry key={one.jobId} state={state} target={one.jobId} say={say} />}
                {act.restore && may(ROLE, 'restore') && one !== moments[0] && <button type="button" aria-disabled={!back} onClick={() => { if (back) ask(one.jobId); }}>{t('buttonRestore')}</button>}
              </div>
            </section>
          )}
        </div>
        {asked && one && <Question title={t('restoreAsk')} line={<>{copy(one.rev)}, <bdi>{who(one)}</bdi>. {t('restoreHint')}</>} no={t('buttonKeep')} yes={t('buttonRestore')} waits={waits || !act.restore} onNo={leave} onYes={() => { leave(); act.restore?.(one.rev, asked.head, asked.shopId); }} />}
      </div>
    </div>,
    document.querySelector('.desk') ?? document.body,
  );
}
