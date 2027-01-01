// The answer on one sheet of paper. This is all that gets printed.
import type { ReactNode } from 'react';
import { brand } from '../../words/brand';
import { Own } from '../../setup/Own';
import type { Key, Words } from '../../setup/words';
import type { Mark, Point } from './rules';
import type { Row, Sheet as Weighed } from './verdict';

export const POINT: Record<Point, Key> = {
  screen: 'pScreen', key: 'pKey', pcs: 'pPcs', own: 'pOwn', job: 'pJob', years: 'pYears', letters: 'pLetters', files: 'pFiles', keys: 'pKeys',
  system: 'pSystem', error200: 'pError', memory: 'pMemory', serial: 'pSerial', print: 'pPrint',
};
const MARK: Record<Mark, Key> = { works: 'markWorks', partly: 'markPartly', notFound: 'markNotFound', notTried: 'markNotTried', yourWord: 'markYourWord' };
/** Five shapes, so nobody needs the colours. */
const SHAPE: Record<Mark, ReactNode> = {
  works: <path d="M3 8.5 6.5 12 13 4.5" />,
  partly: <><circle cx="8" cy="8" r="5.5" /><path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" /></>,
  notFound: <path d="m4 4 8 8M12 4l-8 8" />,
  yourWord: <path d="M2.5 3.5h11v7h-6L4.5 13v-2.5h-2z" strokeLinejoin="round" />,
  notTried: <circle cx="8" cy="8" r="5.5" strokeDasharray="2.4 2.2" />,
};
const HOME = 'https://github.com/StephenSook/1994-is-typing/blob/main/';

/** The try on a program that none of us had seen. */
const BLIND = 'docs/results/blind.md';
const Source = ({ file, t }: { file: string; t: Words['t'] }) => <a href={HOME + file} aria-label={t('source', { file })}><bdi dir="ltr">{file.split('/').at(-1)}</bdi></a>;

function Rows({ rows, words: { t } }: { rows: Row[]; words: Words }) {
  return rows.map(({ rule: { point, when, mark, stop, why, from }, source, values }) => (
    <li key={`${source} ${point} ${when}`} data-point={point} data-mark={mark} data-stop={stop}>
      <b>{t(POINT[point])}</b>
      <span className="mark"><svg viewBox="0 0 16 16" aria-hidden="true">{SHAPE[mark]}</svg>{t(MARK[mark])}</span>
      <p><Own text={t(why, values)} /> <Source file={from.file} t={t} /></p>
    </li>
  ));
}

/** `own`: these words came from the person's files or from their hand. */
export interface Fact { name: string; value: string; own?: true }

/** `reading`: a file is still being read, so there is no answer yet. `onAgain`: empties the whole page. */
export function Sheet({ sheet, words, facts, reading, onAgain }: { sheet: Weighed; words: Words; facts: Fact[]; reading: boolean; onAgain?: () => void }) {
  const { t, list } = words;
  const { open, points, doctor, notSeen, missing } = sheet;
  const verdict = reading && sheet.verdict !== 'leave' ? 'reading' : sheet.verdict;
  return (
    <section className="sheet" aria-labelledby="answer" data-verdict={verdict}>
      <header>
        <h2 id="answer">{t('answer')}</h2>
        <p className="day">{words.day(new Date())}</p>
      </header>
      <p className="verdict" role="status">{verdict === 'open' ? t('open', { n: open }) : t(verdict)}</p>
      {(verdict === 'works' || verdict === 'limits') && <p className="person">{t('person')} <Source file={BLIND} t={t} /></p>}
      {verdict === 'unknown' && missing.length > 0 && <p className="missing">{t('missing', { list: list(missing.map((p) => t(p === 'folder' ? 'folder' : POINT[p]))) })}</p>}
      {facts.length > 0 && <dl>{facts.map(({ name, value, own }) => <div key={name}><dt>{name}</dt><dd><bdi className={own && 'own'}>{value}</bdi></dd></div>)}</dl>}
      <ul className="grid"><Rows rows={points} words={words} /></ul>
      {(doctor.length > 0 || notSeen.length > 0) && <>
        <h3>{t('doctor')}</h3>
        <ul className="grid"><Rows rows={doctor} words={words} /></ul>
        {notSeen.length > 0 && <p className="not-seen">{t('notSeen', { list: list(notSeen.map((p) => t(POINT[p]))) })}</p>}
      </>}
      <footer><bdi dir="ltr">{brand}</bdi></footer>
      <div className="print">
        <button type="button" onClick={() => { print(); }}>{t('print')}</button>
        {onAgain && <button type="button" onClick={onAgain}>{t('again')}</button>}
      </div>
    </section>
  );
}
