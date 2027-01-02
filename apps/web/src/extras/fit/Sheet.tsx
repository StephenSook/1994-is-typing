// The answer on one sheet of paper. This is all that gets printed.
import { brand } from '../../words/brand';
import { Own } from '../../setup/Own';
import { nameOf, type Sample } from '../../setup/samples';
import type { Key, Words } from '../../setup/words';
import { LETTERS, type Mark, type Point } from './rules';
import type { Answers, Row, Sheet as Weighed } from './verdict';

export const POINT: Record<Point, Key> = {
  known: 'pKnown', screen: 'pScreen', key: 'pKey', pcs: 'pPcs', own: 'pOwn', job: 'pJob', years: 'pYears', letters: 'pLetters', files: 'pFiles', keys: 'pKeys',
  system: 'pSystem', error200: 'pError', memory: 'pMemory', serial: 'pSerial', print: 'pPrint',
};
/** The parts of the sheet under the answer. What stops the program stands in the answer itself. */
const PARTS: [mark: Mark, title: Key][] = [['looked', 'saw'], ['open', 'stillOpen'], ['said', 'answered']];
/** What no program can see from the files alone. It stands right below every answer. */
const NEVER: Key[] = ['notFiles', 'notTables', 'notStart', 'notIndexes'];
const HOME = 'https://github.com/StephenSook/1994-is-typing/blob/main/';

function Rows({ rows, answers, words: { t, language } }: { rows: Row[]; answers: Answers; words: Words }) {
  const answered = (point: Point) => (point === 'letters' ? answers.letters && LETTERS[answers.letters] : answers[point as 'key']);
  const said = (point: Point) => {
    if (point !== 'letters') return t(answers[point as 'key']!);
    return answers.letters === 'other' ? t('other') : language(answers.letters!);
  };
  // One link for each file of ours in this part, at the first line that rests on it.
  const first = new Map(rows.flatMap(({ point, lines }) => lines.map((l) => [l.rule.from.file, point] as const)).reverse());
  return rows.map(({ point, lines }) => (
    <li key={point} data-point={point}>
      <b>{t(POINT[point])}</b>
      <div>
        {lines.map(({ rule, values }, i) => <p key={`${i} ${rule.when}`} data-when={rule.when}>{rule.when === answered(point) && <strong>{said(point)}</strong>} <Own text={t(rule.why, values)} /></p>)}
        {[...first].filter(([, at]) => at === point).map(([file]) => <a key={file} href={HOME + file}>{t(file.startsWith('docs/spikes/') ? 'how' : 'notes')}</a>)}
      </div>
    </li>
  ));
}

export interface Fact { name: string; value: string; own?: true }

/** `sample`: these are files of ours. The sheet says so, also on paper. `waits`: the folder is
    still being read, or why it could not be read. That stands in place of an answer, and above
    it when what the person said, or a screen, is enough to stop the program. `note`: a screen is still being read. `onAgain`: empties the whole page. */
export function Sheet({ sheet: { verdict, rows, missing }, answers, words, facts, sample, waits, note, onAgain }: { sheet: Weighed; answers: Answers; words: Words; facts: Fact[]; sample?: Sample; waits?: string; note?: string; onAgain?: () => void }) {
  const { t, list } = words;
  // Nobody could open the program itself. That is the first thing to say under the answer.
  const closed = rows.open.flatMap(({ lines }) => lines).find(({ rule }) => rule.point === 'system' && rule.when === 'unread');
  // Only this one line goes up. What else there is to say about the program stays in its row.
  const shown = { ...rows, open: rows.open.map((row) => ({ ...row, lines: row.lines.filter((line) => line !== closed) })).filter(({ lines }) => lines.length) };
  const silent = waits !== undefined && verdict !== 'stops';
  return (
    <section className="sheet" aria-labelledby="answer" data-verdict={silent ? undefined : verdict}>
      <header>
        <h2 id="answer" tabIndex={-1}>{t('answer')}</h2>
        <p className="day">{words.day(new Date())}</p>
      </header>
      {/* One piece for a screen reader, so the answer is never heard without whose program it is and what we did not check. */}
      <div role="status">
        {sample && <p className="sample"><strong><Own text={t('sample', { name: nameOf(sample) })} /></strong> <bdi dir="ltr">{sample.maker}</bdi>. <a href={`${HOME}programs/${sample.id}/LICENSE`}>{t('pOwn')}{sample.licence && <> <bdi dir="ltr">{sample.licence}</bdi></>}</a> {[sample.source, sample.download].map((url) => url && <a key={url} href={url} dir="ltr">{url.replace(/^https?:\/\/|\/tree\/.*$/g, '')}</a>)}</p>}
        {waits && <p className="note">{waits}</p>}
        {!silent && <>
          <p className="verdict">{t(verdict)}</p>
          {closed && <p className="closed" data-point="system"><Own text={t(closed.rule.why, closed.values)} /></p>}
          {verdict === 'onlyTry' ? <p>{t('next')}</p> : <ul className="grid" data-mark="stops"><Rows rows={rows.stops} answers={answers} words={words} /></ul>}
          <h3>{t('notChecked')}</h3>
          <ul className="never">{NEVER.map((key) => <li key={key}>{t(key)}</li>)}</ul>
        </>}
      </div>
      {note && <p className="note">{note}</p>}
      {facts.length > 0 && <dl>{facts.map(({ name, value, own }) => <div key={name}><dt>{name}</dt><dd><bdi className={own && 'own'}>{value}</bdi></dd></div>)}</dl>}
      {PARTS.map(([mark, title]) => (shown[mark].length > 0 || (mark === 'open' && missing.length > 0)) && (
        <section key={mark} data-mark={mark}>
          <h3>{t(title)}</h3>
          {mark === 'open' && missing.length > 0 && <p className="missing">{t('missing', { list: list(missing.map((p) => t(p === 'folder' ? 'folder' : POINT[p]))) })}</p>}
          {shown[mark].length > 0 && <ul className="grid"><Rows rows={shown[mark]} answers={answers} words={words} /></ul>}
        </section>
      ))}
      <footer><bdi dir="ltr">{brand}</bdi></footer>
      <div className="print">
        <button type="button" onClick={() => { print(); }}>{t('print')}</button>
        {onAgain && <button type="button" onClick={onAgain}>{t('again')}</button>}
      </div>
    </section>
  );
}
