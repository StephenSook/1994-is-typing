import { useState } from 'react';
import type { PhoneModel } from '../../app/usePhone';
import { statusOf } from '../../app/usePhone';
import { useWords } from '../../words/use';
import { Forget } from './Forget';

/** The last entries of this phone, each with its state as it is now. A tap opens it again. Three are enough at first, and all that no shop has:
 *  what this browser keeps of a customer can always be seen here. */
export function LastJobs({ phone }: { phone: PhoneModel }) {
  const words = useWords();
  const { t } = words;
  const [all, setAll] = useState(false);
  const kept = phone.now.mine.filter((m) => !m.sample);
  const mine = kept.filter((m, i) => all || i < 3 || !m.taken);
  if (!mine.length) return null;
  return (
    <section className="last" aria-label={t('lastJobs')}>
      <h3>{t('lastJobs')}</h3>
      <ul>
        {mine.map((m) => {
          const { key, title } = statusOf(phone.now, m.id, words, phone.program);
          const name = Object.values(m.values).find(Boolean);
          return (
            <li key={m.id}>
              <button type="button" data-key={key} onClick={() => phone.show(m.id)}><bdi>{name ?? kindWords(m.kind, t)}</bdi><span>{title}</span></button>
            </li>
          );
        })}
      </ul>
      {mine.length < kept.length && <button type="button" className="ph-quiet last-more" onClick={() => setAll(true)}>{t('buttonMore')} <b>{words.number(kept.length - mine.length)}</b></button>}
      <Forget phone={phone} />
    </section>
  );
}

const kindWords = (kind: string, t: ReturnType<typeof useWords>['t']) => (kind === 'undo' ? t('buttonUndo') : kind === 'restore' ? t('buttonRestore') : t('buttonTake'));
