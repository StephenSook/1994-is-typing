// What the phone shows when its later files did not come: plain, and with every next step that the person needs.
import type { PhoneModel } from '../../app/usePhone';
import { statusOf } from '../../app/usePhone';
import { useWords } from '../../words/use';
import { bringAgain } from './useLater';

interface Props { phone: PhoneModel; failed?: boolean }

const Again = ({ phone, failed }: Props) => {
  const { t } = useWords();
  return failed && <button type="button" className="ph-second" onClick={() => { if (phone.now.link === 'lost') phone.again(); void bringAgain(phone.nothingWritten); }}>{t('buttonRetry')}</button>;
};

/** The state of one entry. */
export function PlainAnswer({ phone, failed, compact }: Props & { compact?: boolean }) {
  const { t } = useWords();
  const { key, title, more } = phone.status!;
  return (
    <div className="answer" data-key={key} data-tone={key === 'saved' ? 'good' : undefined}>
      <div className="answer-say">{key === 'saved' && <span className="pending-tick" aria-hidden="true">&#10003;</span>}<div><p className="answer-title">{title}</p>{!compact && more && <p className="answer-line">{more}</p>}</div></div>
      <button type="button" className="ph-main" onClick={phone.another}>{t('buttonAnother')}</button>
      <Again phone={phone} failed={failed} />
      {compact && more && <p className="answer-line">{more}</p>}
    </div>
  );
}

/** Every entry that this browser keeps, with its state. */
export function PlainList({ phone }: Props) {
  const words = useWords();
  const mine = phone.now.mine.filter((m) => !m.sample);
  return (
    <section className="last" aria-label={words.t('lastJobs')}>
      {mine.length > 0 && <h3>{words.t('lastJobs')}</h3>}
      <ul>{mine.map((m) => <li key={m.id}><button type="button" onClick={() => phone.show(m.id)}><bdi>{Object.values(m.values).find(Boolean) ?? words.t(m.kind as 'undo')}</bdi><span>{statusOf(phone.now, m.id, words, phone.program).title}</span></button></li>)}</ul>
      <Again phone={phone} failed />
    </section>
  );
}
