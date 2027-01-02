import type { UndoPreview } from '@1994/contract';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { PhoneModel } from '../../app/usePhone';
import { useWords } from '../../words/use';
import { Careful } from './Careful';

interface Props { phone: PhoneModel; jobId: string; onOpen: (open: boolean) => void }

/** Takes one entry back. First it shows what would go, from the shop's own answer. That one takes a moment, and the person can stop waiting. */
export function Undo({ phone, jobId, onOpen }: Props) {
  const { t } = useWords();
  const [at, setAt] = useState<UndoPreview | 'waiting' | 'sending'>();
  const head = phone.now.page?.headRev;
  const waiting = useRef<AbortController>(undefined);
  const first = useRef<HTMLButtonElement>(null);
  /** The keyboard was on a button here that is gone after this step. So it goes on at the next one, and never comes from somewhere else. */
  const here = useRef(false);
  const go = (to: typeof at) => {
    const button = first.current;
    here.current = !!(button?.closest('.undo') ?? button)?.contains(document.activeElement);
    setAt(to);
  };

  useLayoutEffect(() => { if (here.current) first.current?.focus(); here.current = false; onOpen(!!at); }, [at, onOpen]);
  useEffect(() => () => { waiting.current?.abort(); onOpen(false); }, [onOpen]);
  // The entry is undone, or gone on in another way, and all of this goes away. Then the keyboard goes to the answer.
  useLayoutEffect(() => () => {
    const foot = first.current?.closest<HTMLElement>('.ph-foot');
    if (foot && (first.current!.closest('.undo') ?? first.current!).contains(document.activeElement)) foot.focus({ preventScroll: true });
  }, []);

  async function ask() {
    const own = waiting.current = new AbortController();
    go('waiting');
    const preview = await phone.previewUndo(jobId, own.signal);
    // Whoever said "Keep it" has gone on.
    if (!own.signal.aborted) go(preview);
  }
  // What would go was read from one version of the book. When the book goes on, that list is over, and the shop is asked again.
  const old = typeof at === 'object' && head !== undefined && head !== at.expectedHead;
  const again = useEffectEvent(ask);
  // Before the next picture on the glass, and after this one is done, so that the keyboard is still where it was.
  useLayoutEffect(() => { if (old) queueMicrotask(() => void again()); }, [old]);
  const keep = () => { waiting.current?.abort(); go(undefined); };
  const keepIt = <button ref={first} type="button" className="ph-second" onClick={keep}>{t('buttonKeep')}</button>;

  return (
    <>
      <p className="answer-line undo-say" role="status">{at === 'waiting' && t('moment')}</p>
      {at === 'waiting' ? keepIt : !at || at === 'sending' ? <button ref={first} type="button" className="ph-quiet" aria-disabled={!!at} onClick={() => { if (!at) void ask(); }}>{t('buttonUndo')}</button> : (
        <div className="undo" role="group" aria-label={t('undoAsk')}>
          <p className="undo-ask">{t('undoAsk')}</p>
          <ul>{at.gone.map((row) => <li key={`${row.file} ${row.rowNumber}`}><bdi>{Object.values(row.after ?? row.before ?? {}).filter(Boolean).slice(0, 2).join(', ')}</bdi></li>)}</ul>
          {at.laterJobs > 0 && <p className="answer-line">{t('undoLater', { count: at.laterJobs })}</p>}
          <div className="answer-pair">
            {keepIt}
            {/* A list that was read again is another question. */}
            <Careful what={`undo ${at.previewId}`} className="ph-second" onAnswer={() => { go('sending'); void phone.undo(at).then((went) => { if (went !== false) go(undefined); else if (!waiting.current!.signal.aborted) void ask(); }); }}>{t('buttonUndo')}</Careful>
          </div>
        </div>
      )}
    </>
  );
}
