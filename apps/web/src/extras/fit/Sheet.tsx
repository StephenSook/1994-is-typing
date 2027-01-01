// The answer on one sheet of paper. This is all that gets printed.
import type { ReactNode } from 'react';
import { brand } from '../../words/brand';
import { Own } from '../../setup/Own';
import type { Key, Words } from '../../setup/words';
import type { Mark, Point } from './rules';
import type { Answers, Row, Sheet as Weighed } from './verdict';

export const POINT: Record<Point, Key> = {
  known: 'pKnown', screen: 'pScreen', key: 'pKey', pcs: 'pPcs', own: 'pOwn', job: 'pJob', years: 'pYears', letters: 'pLetters', files: 'pFiles', keys: 'pKeys',
  system: 'pSystem', error200: 'pError', memory: 'pMemory', serial: 'pSerial', print: 'pPrint',
};
const MARK: Record<Mark, Key> = { stops: 'markStops', open: 'markOpen', said: 'markSaid', looked: 'markLooked' };
/** Four shapes, so nobody needs the colours. */
const SHAPE: Record<Mark, ReactNode> = {
  stops: <path d="m4 4 8 8M12 4l-8 8" />,
  open: <circle cx="8" cy="8" r="5.5" strokeDasharray="2.4 2.2" />,
  said: <path d="M2.5 3.5h11v7h-6L4.5 13v-2.5h-2z" strokeLinejoin="round" />,
  looked: <><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" strokeLinejoin="round" /><circle cx="8" cy="8" r="1.5" /></>,
};
/** What no program can see from the files alone. It stands below every answer, also below the best one. */
const NEVER: Key[] = ['notFiles', 'notTables', 'notStart', 'notIndexes'];
const HOME = 'https://github.com/StephenSook/1994-is-typing/blob/main/';

function Rows({ rows, answers, words: { t, language } }: { rows: Row[]; answers: Answers; words: Words }) {
  const said = (point: Point) => {
    if (point !== 'letters') return point in answers ? t(answers[point as 'key']!) : '';
    return answers.letters === 'other' ? t('other') : language(answers.letters!);
  };
  return rows.map(({ point, mark, lines }) => (
    <li key={point} data-point={point} data-mark={mark}>
      <b>{t(POINT[point])}</b>
      <span className="mark"><svg viewBox="0 0 16 16" aria-hidden="true">{SHAPE[mark]}</svg>{t(MARK[mark])}</span>
      <div>
        {lines.map(({ rule, values }, i) => <p key={`${i} ${rule.when}`} data-when={rule.when}>{rule.mark === 'said' && <strong>{said(point)}</strong>} <Own text={t(rule.why, values)} /></p>)}
        {[...new Set(lines.map((l) => l.rule.from.file))].map((file) => <a key={file} href={HOME + file}>{t(file.startsWith('docs/spikes/') ? 'how' : 'notes')}</a>)}
      </div>
    </li>
  ));
}

export interface Fact { name: string; value: string; own?: true }

/** `reading`: a file is still being read, so there is no answer yet. `reason`: why the folder could not be read. `onAgain`: empties the whole page. */
export function Sheet({ sheet: { verdict, rows, missing }, answers, words, facts, reading, reason, onAgain }: { sheet: Weighed; answers: Answers; words: Words; facts: Fact[]; reading: boolean; reason?: string; onAgain?: () => void }) {
  const { t, list } = words;
  const now = reading && verdict !== 'stops' ? 'reading' : verdict;
  return (
    <section className="sheet" aria-labelledby="answer" data-verdict={now}>
      <header>
        <h2 id="answer">{t('answer')}</h2>
        <p className="day">{words.day(new Date())}</p>
      </header>
      <p className="verdict" role="status">{t(now)}</p>
      {now === 'nothing' && <p className="next">{t('next')}</p>}
      {now === 'unknown' && reason && <p>{reason}</p>}
      {now === 'unknown' && <p className="next">{t('missing', { list: list(missing.map((p) => t(p === 'folder' ? 'folder' : POINT[p]))) })}</p>}
      {facts.length > 0 && <dl>{facts.map(({ name, value, own }) => <div key={name}><dt>{name}</dt><dd><bdi className={own && 'own'}>{value}</bdi></dd></div>)}</dl>}
      {rows.length > 0 && <ul className="grid"><Rows rows={rows} answers={answers} words={words} /></ul>}
      <h3>{t('notChecked')}</h3>
      <ul className="never">{NEVER.map((key) => <li key={key}>{t(key)}</li>)}</ul>
      <footer><bdi dir="ltr">{brand}</bdi></footer>
      <div className="print">
        <button type="button" onClick={() => { print(); }}>{t('print')}</button>
        {onAgain && <button type="button" onClick={onAgain}>{t('again')}</button>}
      </div>
    </section>
  );
}
