import type { Tried } from './build';
import type { Words } from './words';

/** What the learner did with every program it was tried on, in earlier runs on our computer. The live run on this page can end in another way.
 *  So each card says it, also the one of the program that is learned above. The one it could not learn has the same place as the others. */
export function Others({ tried, words: { t, lang } }: { tried: Tried[]; words: Words }) {
  const country = new Intl.DisplayNames(lang, { type: 'region' });
  const CODES: Record<string, string> = { Brazil: 'BR', India: 'IN', USA: 'US' };
  return (
    <section className="others" aria-labelledby="h-others">
      <h2 id="h-others">{t('others')}</h2>
      <p>{t('othersWhy')}</p>
      <ul>
        {tried.map((p) => (
          <li key={p.id} data-learned={p.learned}>
            <h3><bdi dir="ltr">{p.home ? <a href={p.home}>{p.name}</a> : p.name}</bdi></h3>
            <p className="where">{[p.country && country.of(CODES[p.country] ?? p.country), p.year].filter(Boolean).join(', ')}</p>
            <p className="earlier">{t('earlier')}</p>
            <p className="verdict">{t(p.learned ? 'learned' : 'notLearned')}</p>
            {/* Without bytes the row stays, so the cards keep standing level. */}
            {!p.bytes ? <div /> : (
              <div className="amount">
                <i aria-hidden="true"><i style={{ inlineSize: `${(100 * p.bytes[0]) / p.bytes[1]}%` }} /></i>
                <span>{t('understood', { n: p.bytes[0], of: p.bytes[1] })}</span>
              </div>
            )}
            {p.test && p.unseen
              ? <dl><div><dt>{t('good')}</dt><dd>{t('nOf', { n: p.test[0], of: p.test[1] })}</dd></div><div><dt>{t('never')}</dt><dd>{t('nOf', { n: p.unseen[0], of: p.unseen[1] })}</dd></div></dl>
              : <p>{t('noTest')}. {t(p.boxes[0] < p.boxes[1] ? 'noForm' : 'notReached', { n: p.boxes[0], of: p.boxes[1] })}</p>}
            {(['blind', 'ourOwn'] as const).map((key) => p[key] && <p key={key}>{t(key)}</p>)}
            <p className="hand">{t('fromPerson', { keys: p.person.keys, answers: p.person.answers, texts: p.person.texts }).replace(/ (?=\p{Nd})/gu, '\u00a0')}{p.person.layout && ` ${t('layout')}`}{p.person.uncounted && `. ${t('uncounted')}`}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
