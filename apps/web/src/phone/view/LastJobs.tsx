import type { PhoneModel } from '../../app/usePhone';
import { statusOf } from '../../app/usePhone';
import { useWords } from '../../words/use';
import { Forget } from './Forget';

/** The last three entries of this phone, each with its state as it is now. A tap opens it again. */
export function LastJobs({ phone }: { phone: PhoneModel }) {
  const words = useWords();
  const { t } = words;
  const mine = phone.now.mine.filter((m) => !m.sample).slice(0, 3);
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
      <Forget phone={phone} />
    </section>
  );
}

const kindWords = (kind: string, t: ReturnType<typeof useWords>['t']) => (kind === 'undo' ? t('buttonUndo') : kind === 'restore' ? t('buttonRestore') : t('buttonTake'));
