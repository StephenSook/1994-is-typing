import type { ReceiptView } from '@1994/contract';
import { lazy, Suspense, useState } from 'react';
import { Guard } from '../../app/Guard';
import { Download } from '../../desk/files/Download';
import { open as question } from '../../desk/history/asked';
import { useQuestion } from '../../desk/history/useQuestion';
import { Question } from '../../desk/Question';
import { practising } from '../../app/now';
import type { DeskState } from '../../desk/types';
import { useSeen } from '../../desk/useSeen';
import { whyEmpty } from '../../desk/whatNow';
import { useWords } from '../../words/use';
import { copiesOf, savedIds } from './copies';

const History = lazy(() => import('../../desk/history/History'));
const OpenHistory = lazy(() => import('../../desk/history/OpenHistory'));

/** Every saved entry made a full copy of the shop's files. Any of them can be put back. */
export function FilesWindow({ state }: { state: DeskState }) {
  const { t, number } = useWords();
  const [picked, setPicked] = useState<number>();
  const [open, setOpen] = useState(false);
  const { now } = state;
  const local = practising(now);
  useSeen(state.act, 'files', savedIds(now));
  // The practice copy keeps its newest book and no older one.
  const copies = copiesOf(now).slice(0, local ? 1 : undefined);
  const { restore, download } = state.act;
  const one = copies.find((c) => c.rev === picked) ?? copies[0];
  const rev = one?.rev;
  const { q, waits, over, put, leave } = useQuestion(now);
  // Only from the newest book that this list shows.
  const back = !!one && now.page?.headRev === copies[0]!.rev && one !== copies[0];
  const asked = q && <Question title={t('restoreAsk')} line={<>{t('copy')} {number(Number(q.target))}, <bdi>{q.device}</bdi>. {t('restoreHint')}</>} no={t('buttonKeep')} yes={t('buttonRestore')} waits={waits || !restore} onNo={leave} onYes={() => { leave(); restore?.(q); }} />;
  // The same one in both answers below, so it stays open while the list is empty for a moment.
  const history = open && <Guard key="history" instead={null} onBreak={() => setOpen(false)}><Suspense><History state={state} onClose={() => setOpen(false)} /></Suspense></Guard>;
  if (rev === undefined) return <><p className="win-empty">{whyEmpty(state, 'filesEmpty', t)}</p>{history}{asked}</>;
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
        {restore && copies.length > 1 && <button type="button" aria-disabled={!back} onClick={() => { if (back) put(question(now, 'restore', String(rev), one.jobId)); }}>{t('buttonRestore')}</button>}
        <Guard instead={null}><Suspense><OpenHistory onOpen={() => setOpen(true)} /></Suspense></Guard>
        <Download file={local ? copies[0]?.file : undefined} give={download} />
      </div>
      {over && <p className="win-note" role="status">{t('conflict')}</p>}
      <p className="win-note">{t(local ? 'practiceBook' : 'downloadLater')}</p>
      {history}
      {asked}
    </>
  );
}
