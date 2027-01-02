import { useWords } from '../../words/use';
import type { Run, Side } from './run';
import type { Key, Words } from './words';

/** What was measured, side by side. It compares nothing and adds nothing. */
export function Table({ run, words: { t, lang }, label }: { run: Run; words: Words; label: (key: string) => string }) {
  const { number } = useWords();
  const sides = [run.hand!, run.form!] as const;
  const seconds = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format;
  const row = (key: Key, of: (side: Side) => string, name: string = key) => <tr data-row={name}><th scope="row">{t(key)}</th>{sides.map((side, i) => <td key={i} data-side={i ? 'form' : 'hand'}>{of(side)}</td>)}</tr>;
  const done = (side: Side, value: number) => (side.stopped ? t('stopped') : seconds(value));
  const differs = [...new Map(sides.flatMap((s) => s.differs).map((d) => [`${d.key} ${d.found}`, d])).values()];
  return (
    <div className="vs-result">
      <table>
        <thead><tr><td /><th scope="col">{t('hand')}</th><th scope="col">{t('form')}</th></tr></thead>
        <tbody>
          {row('seconds', (s) => seconds(s.seconds))}
          {row('until', (s) => done(s, s.until))}
          {row('keys', (s) => number(s.keys))}
          {sides.some((s) => s.taps) && row('taps', (s) => number(s.taps))}
          {row('wrong', (s) => number(s.wrong))}
          {row('helps', (s) => number(s.help))}
          {row('same', (s) => t(s.right ? 'yes' : 'no'))}
        </tbody>
      </table>
      {differs.map(({ key, found, asked }) => <p key={key + found}>{t('differs', { label: label(key), found: found || t('nothing'), asked: asked || t('nothing') })}</p>)}
      {sides.some((s) => s.helped) && <p>{t('helped')}</p>}
      {sides.some((s) => s.away) && <p>{t('away')}</p>}
      <p>{t('only')}</p>
    </div>
  );
}
