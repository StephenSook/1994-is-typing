import { oldWords } from '../words';
import { given } from './given';
import type { State } from './state';
import type { Words } from './words';

/** The form that grows on the phone. A box is a dotted place until its bytes were found in the file. */
export function PhoneForm({ s, words: { t, bytes }, open, onPick }: { s: State; words: Words; open?: string; onPick: (key: string) => void }) {
  const { tests } = s;
  const tested = s.stage === 'test' || s.stage === 'unseen';
  return (
    <section className="phone" aria-labelledby="h-phone">
      <h2 id="h-phone">{t('phone')}</h2>
      {s.boxes.length === 0 && <p className="none">{t('noBoxes')}</p>}
      <ul>
        {s.boxes.map((b) => {
          const found = s.found[b.key];
          const known = found ?? (s.settled && b.column ? { column: b.column, stored: b.first } : undefined);
          const len = s.file?.cells.filter((c) => c.box === b.key).length;
          return (
            <li key={b.key}>
              <button type="button" data-box={b.key} data-at={b.at.join()} data-column={known?.column} data-known={!!known || undefined} data-found={!!found || undefined} aria-pressed={open === b.key} disabled={!known} onClick={() => onPick(b.key)}>
                <span {...oldWords(given.language)}>{b.label}</span>
                {known ? <><b dir="ltr">{known.stored}</b><small><bdi dir="ltr">{known.column}</bdi>, {bytes(len ?? 0)}</small></> : <small>{t('noPlace')}</small>}
              </button>
            </li>
          );
        })}
      </ul>
      <dl className="tests" data-on={tested || undefined}>
        {([['good', tests.test], ['never', tests.unseen]] as const).map(([key, { good, of }]) => (
          <div key={key} data-full={good === of || undefined}><dt>{t(key)}</dt><dd>{t('nOf', { n: good, of })}</dd></div>
        ))}
        {/* Information, and no gate: a wrong value is no record. */}
        {s.verdict?.fate && <div><dt>{t('bad')}</dt><dd>{t(s.verdict.fate === 'refused' ? 'refused' : 'cannotSay')}</dd></div>}
      </dl>
    </section>
  );
}
