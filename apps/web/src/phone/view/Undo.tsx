import type { UndoPreview } from '@1994/contract';
import { useState } from 'react';
import type { PhoneModel } from '../../app/usePhone';
import { useWords } from '../../words/use';
import { Careful } from './Careful';

/** Takes one entry back. First it shows what would go, from the shop's own answer. */
export function Undo({ phone, jobId }: { phone: PhoneModel; jobId: string }) {
  const { t } = useWords();
  const [asked, setAsked] = useState<UndoPreview | 'soon'>();
  if (!asked || asked === 'soon') {
    return (
      <button type="button" className="ph-quiet" disabled={asked === 'soon'} onClick={() => { setAsked('soon'); void phone.previewUndo(jobId).then(setAsked); }}>{t('buttonUndo')}</button>
    );
  }
  return (
    <div className="undo" role="group" aria-label={t('undoAsk')}>
      <p className="undo-ask">{t('undoAsk')}</p>
      <ul>{asked.gone.map((row) => <li key={`${row.file} ${row.rowNumber}`}><bdi>{Object.values(row.after ?? row.before ?? {}).filter(Boolean).slice(0, 2).join(', ')}</bdi></li>)}</ul>
      {asked.laterJobs > 0 && <p className="answer-line">{t('undoLater', { count: asked.laterJobs })}</p>}
      <div className="answer-pair">
        <button type="button" className="ph-second" autoFocus onClick={() => setAsked(undefined)}>{t('buttonKeep')}</button>
        <Careful what={`undo ${jobId}`} className="ph-second" onAnswer={() => { setAsked('soon'); void phone.undo(asked).then(() => setAsked(undefined)); }}>{t('buttonUndo')}</Careful>
      </div>
    </div>
  );
}
