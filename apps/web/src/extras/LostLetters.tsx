import type { Field } from '@1994/contract';
import { useWords } from '../words/use';
import type { Lost } from './lost';
import type { ExtraWords } from './words';

/** Each box where the file and the request differ, one under the other. Letters that were cut off are struck out, and counted in words. */
export function LostLetters({ lost, fields, words }: { lost: readonly Lost[]; fields: readonly Field[]; words: ExtraWords }) {
  const { t } = useWords();
  return (
    <section className="x-lost" aria-labelledby="x-lost">
      <h3 id="x-lost">{words.t('lost')}</h3>
      {lost.map(({ key, asked, found, missing, cut }) => (
        <div key={key} data-box={key}>
          <strong>{fields.find((f) => f.key === key)?.label ?? key}</strong>
          <dl>
            <div><dt>{t('sent')}</dt><dd><bdi>{cut ? <>{found}<s>{asked.slice(found.length)}</s></> : asked}</bdi></dd></div>
            <div><dt>{t('found')}</dt><dd><bdi>{found || t('empty')}</bdi></dd></div>
          </dl>
          {missing > 0 && <p>{words.t('missing', { count: missing })}</p>}
        </div>
      ))}
    </section>
  );
}
