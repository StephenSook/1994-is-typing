import type { UndoPreview, Vals } from '@1994/contract';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Careful } from '../../phone/view/Careful';
import { useWords } from '../../words/use';
import type { DeskState, NoPreview } from '../types';
import { open, type Question } from './asked';
import { boxesFor } from './rights';
import { useQuestion } from './useQuestion';
import type { useSay } from './useSay';

/** Takes one entry back: what would go, how much stays, and only then the button. */
export function UndoEntry({ state, target, say }: { state: DeskState; target: string; say: ReturnType<typeof useSay> }) {
  const { now, form, act: { previewUndo, undo } } = state;
  const { t } = useWords();
  const { q, waits, over, put, leave } = useQuestion(now);
  /** What the shop answered to this one question: what would go, and the record that the receipt has to name. */
  const [answer, setAnswer] = useState<{ to: Question; preview: UndoPreview; key: string; file: string }>();
  const [none, setNone] = useState<NoPreview | 'noAnswer'>();
  const self = useRef<HTMLDivElement>(null);
  /** The keyboard goes on to the next step only when it was still in this one. */
  const had = useRef(false);
  const go = (change: () => void) => { had.current = !!self.current?.contains(document.activeElement); change(); };
  useLayoutEffect(() => { if (had.current) self.current?.querySelector<HTMLElement>('[data-first]')?.focus(); had.current = false; });
  // The shop can need minutes. Whoever says no, or whose question is over, does not wait for it any longer.
  const waiting = useRef<{ q: Question; end: AbortController }>(undefined);
  useEffect(() => { if (waiting.current?.q !== q) waiting.current?.end.abort(); }, [q]);
  useEffect(() => () => waiting.current?.end.abort(), []);
  if (!previewUndo || !undo) return null;

  const keep = () => go(leave);
  const start = () => {
    const next = open(now, 'undo', '', target);
    go(() => { setNone(undefined); put(next); });
    if (!next) return;
    const end = new AbortController();
    waiting.current = { q: next, end };
    void previewUndo(target, end.signal, next.shopId).then((preview) => {
      if (end.signal.aborted) return;
      const { file } = form;
      if (typeof preview === 'string') return go(() => { leave(); setNone(preview); });
      const key = preview?.gone.find((row) => row.file === file)?.key;
      const good = preview?.targetJobId === target && preview.expectedHead === next.head && key !== undefined;
      go(() => { if (good) setAnswer({ to: next, preview, key, file }); else { leave(); setNone('noAnswer'); } });
    });
  };
  const details = `goes-${target}`;
  if (q && answer?.to === q) {
    const { preview, key, file } = answer;
    return (
      <div className="hist-undo" role="group" aria-label={t('undoAsk')} ref={self}>
        <div id={details}>
          <h4>{say('goes')}</h4>
          {preview.gone.map((row) => <GoneRow key={`${row.file} ${row.key}`} row={row} state={state} say={say} />)}
          <p>{say('stays', { n: preview.laterJobs })}</p>
        </div>
        <div className="hist-pair">
          <button type="button" data-first aria-describedby={details} onClick={keep}>{t('buttonKeep')}</button>
          <Careful what={`undo ${preview.previewId}`} busy={waits} onAnswer={() => { keep(); void undo(preview, { ...q, target: key, file }); }}>{t('buttonUndo')}</Careful>
        </div>
      </div>
    );
  }
  return (
    <div className="hist-undo" data-asking={!!q || undefined} ref={self}>
      <p role="status">{q ? say('looking') : none ? (none === 'noAnswer' ? say(none) : t(none)) : over ? say('moved') : ''}</p>
      {q ? <button key="keep" type="button" data-first onClick={keep}>{t('buttonKeep')}</button>
        : <button key="ask" type="button" data-first onClick={start}>{none || over ? say('again') : say('undoThis')}</button>}
    </div>
  );
}

/** Only boxes that this person may see. What stands in the row besides them is named, and not shown. */
function GoneRow({ row, state: { form }, say }: { row: UndoPreview['gone'][number]; state: DeskState; say: ReturnType<typeof useSay> }) {
  const values: Vals = row.after ?? row.before ?? {};
  const seen = boxesFor(form).flatMap((f) => { const key = [f.key, f.box.column].find((k) => values[k]?.trim()); return key ? [{ key, label: f.label, text: values[key]! }] : []; });
  const more = Object.entries(values).some(([key, text]) => text.trim() && !seen.some((s) => s.key === key));
  return (
    <>
      <table className="hist-gone"><tbody>{seen.map((b) => <tr key={b.key}><th scope="row">{b.label}</th><td><bdi>{b.text}</bdi></td></tr>)}</tbody></table>
      {more && <p>{say('rest')}</p>}
    </>
  );
}
