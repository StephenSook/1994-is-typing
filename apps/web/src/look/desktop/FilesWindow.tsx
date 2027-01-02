import type { ReceiptView } from '@1994/contract';
import { useState } from 'react';
import { Question } from '../../desk/Question';
import { practising } from '../../app/now';
import { seenNow, type Seen } from '../../app/seen';
import type { DeskState } from '../../desk/types';
import { useSeen } from '../../desk/useSeen';
import { whyEmpty } from '../../desk/whatNow';
import { useWords } from '../../words/use';
import { copiesOf, savedIds } from './copies';

/** Every saved entry made a full copy of the shop's files. Any of them can be put back. */
export function FilesWindow({ state }: { state: DeskState }) {
  const { t, number } = useWords();
  const [picked, setPicked] = useState<number>();
  /** What the question is about: this copy, over the book that was on the page then. */
  const [asking, setAsking] = useState<Seen & { rev: number }>();
  const local = practising(state.now);
  useSeen(state.act, 'files', savedIds(state.now));
  // The practice copy keeps its newest book and no older one.
  const copies = copiesOf(state.now).slice(0, local ? 1 : undefined);
  const head = state.now.page?.headRev;
  const { restore, download } = state.act;
  const file = local ? copies[0]?.file : undefined;
  const rev = copies.find((c) => c.rev === picked)?.rev ?? copies[0]?.rev;
  if (rev === undefined) return <p className="win-empty">{whyEmpty(state, 'filesEmpty', t)}</p>;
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
                <td><bdi>{local ? t('practice') : copy.device}</bdi></td><td dir="ltr">{copy.rowsAfter === undefined ? '' : number(copy.rowsAfter)} {change(copy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="win-buttons">
        {/* With one copy there is nothing to go back to. A button that is only quiet keeps the keyboard, a disabled one loses it. */}
        {restore && copies.length > 1 && <button type="button" aria-disabled={rev === head} onClick={() => { if (rev !== head) setAsking({ ...seenNow(state.now), rev }); }}>{t('buttonRestore')}</button>}
        {download && file && <button type="button" onClick={() => download(file)}>{t('buttonDownload')} <bdi dir="ltr">{file}</bdi></button>}
      </div>
      <p className="win-note">{t(local ? 'practiceBook' : 'downloadLater')}</p>
      {asking && <Question title={t('restoreAsk')} line={t('restoreHint')} no={t('buttonKeep')} yes={t('buttonRestore')} onNo={() => setAsking(undefined)} onYes={() => { setAsking(undefined); restore?.(asking); }} />}
    </>
  );
}
