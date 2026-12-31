import type { ReceiptView } from '@1994/contract';
import { useState } from 'react';
import { Question } from '../../desk/Question';
import type { DeskState } from '../../desk/types';
import { useWords } from '../../words/use';
import { copiesOf } from './copies';

/** Every saved entry made a full copy of the shop's files. Any of them can be put back. */
export function FilesWindow({ state }: { state: DeskState }) {
  const { t, number } = useWords();
  const [picked, setPicked] = useState<number>();
  const [asking, setAsking] = useState(false);
  const copies = copiesOf(state.now);
  const head = state.now.page?.headRev;
  const { restore } = state.act;
  const rev = copies.find((c) => c.rev === picked)?.rev ?? copies[0]?.rev;
  if (rev === undefined) return <p className="win-empty">{t('filesEmpty')}</p>;
  const change = ({ kind, rowsBefore, rowsAfter }: ReceiptView) => {
    const n = rowsBefore === undefined || rowsAfter === undefined ? 0 : rowsAfter - rowsBefore;
    return n ? `${n > 0 ? '+' : '-'}${number(Math.abs(n))}` : kind === 'edit' ? '=' : '';
  };
  return (
    <>
      <div className="copies-scroll">
        <table className="copies">
          <thead><tr><th>{t('copy')}</th><th>{t('device')}</th><th>{t('rows')}</th></tr></thead>
          <tbody>
            {copies.map((copy) => (
              <tr key={copy.rev} data-picked={copy.rev === rev || undefined}>
                <td><label><input type="radio" name="copy" checked={copy.rev === rev} onChange={() => setPicked(copy.rev)} />{number(copy.rev)}</label></td>
                <td><bdi>{copy.device}</bdi></td><td dir="ltr">{copy.rowsAfter === undefined ? '' : number(copy.rowsAfter)} {change(copy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="win-buttons">
        {restore && <button type="button" disabled={rev === head} onClick={() => setAsking(true)}>{t('buttonRestore')}</button>}
      </div>
      <p className="win-note">{t('downloadLater')}</p>
      {asking && <Question title={t('restoreAsk')} line={t('restoreHint')} no={t('buttonKeep')} yes={t('buttonRestore')} onNo={() => setAsking(false)} onYes={() => { setAsking(false); restore?.(rev); }} />}
    </>
  );
}
