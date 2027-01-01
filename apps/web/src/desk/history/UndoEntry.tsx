import type { UndoPreview, Vals } from '@1994/contract';
import { useEffect, useRef } from 'react';
import { settled, stateOf } from '../../app/now';
import { useWords } from '../../words/use';
import type { DeskState } from '../types';
import { boxesFor } from './rights';
import type { useSay } from './useSay';
import { useUndo } from './useUndo';

/** Takes one entry back: what would go, how much stays, and only then the button. */
export function UndoEntry({ state, target, say }: { state: DeskState; target: string; say: ReturnType<typeof useSay> }) {
  const { t } = useWords();
  const { undo, job, waits: blind, rest, ask, yes } = useUndo(state, target);
  const open = undo.at === 'shown' || undo.at === 'sending';
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(open);
  // The answer that had the keyboard is gone, so it goes back to the button that asked.
  useEffect(() => { if (was.current && !open) button.current?.focus(); was.current = open; }, [open]);
  const wish = state.now.mine.find((m) => m.kind === 'undo' && m.of === target);
  if (!ask || !yes) return null;
  if (undo.at === 'shown' || undo.at === 'sending') {
    const { gone, laterJobs } = undo.preview;
    return (
      <div className="hist-undo" role="group" aria-label={t('undoAsk')}>
        <h4>{say('goes')}</h4>
        {gone.map((row) => <GoneRow key={`${row.file} ${row.key}`} row={row} state={state} say={say} />)}
        <p>{say('stays', { n: laterJobs })}</p>
        <Pair no={t('buttonKeep')} yes={t('buttonUndo')} busy={undo.at === 'sending'} waits={blind} onNo={rest} onYes={() => void yes()} />
      </div>
    );
  }
  // After the yes: with an answer the job tells the rest. Without one it is not known, and without a job nothing went.
  const why = undo.at === 'over' ? say(undo.why) : undo.at === 'none' ? say('noAnswer') : undo.at === 'sent' ? (!wish ? say('refused') : !wish.taken ? say('noClear') : '') : '';
  const waits = undo.at === 'asking' || (undo.at === 'sent' && !why && (!settled(job) || stateOf(state.now, job!) === 'refreshing'));
  return (
    <div className="hist-undo" data-asking={undo.at === 'asking' || undefined}>
      <p role="status">{undo.at === 'asking' ? say('looking') : why}</p>
      <button type="button" ref={button} aria-disabled={waits} onClick={() => { if (!waits) void ask(); }}>{why ? say('again') : say('undoThis')}</button>
      {undo.at === 'asking' && <button type="button" onClick={() => { rest(); button.current?.focus(); }}>{t('buttonKeep')}</button>}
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

function Pair({ no, yes, busy, waits, onNo, onYes }: { no: string; yes: string; busy: boolean; waits: boolean; onNo: () => void; onYes: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  // The quiet answer has the keyboard first.
  useEffect(() => { first.current?.focus(); first.current?.scrollIntoView?.({ block: 'nearest' }); }, []);
  return (
    <div className="hist-pair">
      <button type="button" ref={first} aria-disabled={busy} onClick={() => { if (!busy) onNo(); }}>{no}</button>
      <button type="button" aria-disabled={busy || waits} onClick={() => { if (!busy && !waits) onYes(); }}>{yes}</button>
    </div>
  );
}
