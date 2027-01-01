import type { UndoPreview } from '@1994/contract';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PhoneModel } from '../../app/usePhone';
import { useWords } from '../../words/use';

interface Props { phone: PhoneModel; jobId: string; onOpen: (open: boolean) => void }

/** Takes one entry back. First it shows what would go, from the shop's own answer. That one takes a moment, and the person can stop waiting. */
export function Undo({ phone, jobId, onOpen }: Props) {
  const { t } = useWords();
  const [at, setAt] = useState<UndoPreview | 'waiting' | 'sending'>();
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

  async function ask() {
    const own = waiting.current = new AbortController();
    go('waiting');
    const preview = await phone.previewUndo(jobId, own.signal);
    // Whoever said "Keep it" has gone on.
    if (!own.signal.aborted) go(preview);
  }
  const keep = () => { waiting.current?.abort(); go(undefined); };
  const keepIt = <button ref={first} type="button" className="ph-second" onClick={keep}>{t('buttonKeep')}</button>;

  return (
    <>
      <p className="answer-line undo-say" role="status">{at === 'waiting' && t('moment')}</p>
      {at === 'waiting' ? keepIt : !at || at === 'sending' ? <button ref={first} type="button" className="ph-quiet" disabled={!!at} onClick={() => void ask()}>{t('buttonUndo')}</button> : (
        <div className="undo" role="group" aria-label={t('undoAsk')}>
          <p className="undo-ask">{t('undoAsk')}</p>
          <ul>{at.gone.map((row) => <li key={`${row.file} ${row.rowNumber}`}><bdi>{Object.values(row.after ?? row.before ?? {}).filter(Boolean).slice(0, 2).join(', ')}</bdi></li>)}</ul>
          {at.laterJobs > 0 && <p className="answer-line">{t('undoLater', { count: at.laterJobs })}</p>}
          <div className="answer-pair">
            {keepIt}
            <button type="button" className="ph-second" onClick={() => { go('sending'); void phone.undo(at).then(() => go(undefined)); }}>{t('buttonUndo')}</button>
          </div>
        </div>
      )}
    </>
  );
}
