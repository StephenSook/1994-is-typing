import type { ReceiptView } from '@1994/contract';
import type { ReactNode } from 'react';
import type { PhoneModel } from '../../app/usePhone';
import { PixelText } from '../../desk/PixelText';
import { Trick } from '../../extras/trick';
import { oldWords } from '../../words';
import { useWords } from '../../words/use';
import { Careful } from './Careful';
import { Cross, Slips, Tick } from './marks';
import { NoSignal } from './NoSignal';
import { Proof } from './Proof';
import { ThrowAway } from './ThrowAway';
import { Undo } from './Undo';

type Tone = 'plain' | 'old' | 'good' | 'warn' | 'stop';
type Key = NonNullable<PhoneModel['status']>['key'];
const TONES: Partial<Record<Key, Tone>> = {
  typing: 'old', saved: 'good', saved_in_browser: 'good', read_back: 'good', refused: 'stop', conflict: 'warn', unsure: 'warn', set_aside: 'warn',
  unknown: 'warn', power_cut: 'warn', waiting_on_phone: 'warn', offline: 'warn', dropped: 'warn', old_app: 'warn',
};
/** A code such as strange_screen is for us. Everything else is what the old program really said. */
const isCode = (reason: string) => /^[a-z0-9_]+$/.test(reason);

/** Long words take the small letters, so they stay on one line. */
const cellFor = (words: string) => (words.length > 22 ? 8 : 12);

/** The foot of the phone after Save. One fact, one next step. */
export function Answer({ phone }: { phone: PhoneModel }) {
  const { t, lang } = useWords();
  const { status, job, entry, sample } = phone;
  if (!status || !entry) return null;
  const { key, title, more } = status;
  const why = phone.now.fate?.(entry.id, lang)?.why;
  const Ask = phone.now.question?.under(entry.id);
  const reason = job?.reason;
  const good = TONES[key] === 'good';
  // The browser is full. A new practice book is the only thing here that makes room.
  const stuck = key === 'unsure' || key === 'set_aside';
  const twice = !sample && phone.twice && stuck;
  const noRoom = key === 'set_aside' && phone.practising && (reason === 'storage_full' || phone.now.practice === 'full');
  const said = key === 'refused' && reason && !isCode(reason) && reason;
  // One open question, one green button: its own. What leads away from it comes back when it is answered.
  const button = (label: string, onClick: () => void, main = false): ReactNode => <button type="button" className={main && !Ask ? 'ph-main' : 'ph-second'} onClick={onClick}>{label}</button>;
  /** An answer after which something is typed or given up. Each time the entry is in another state it is another question. */
  const answer = (label: string, onAnswer: () => void, main = false): ReactNode => <Careful what={`${entry.id} ${key} ${job?.stateVersion} ${entry.noted} ${twice}`} className={main && !Ask ? 'ph-main' : 'ph-second'} onAnswer={onAnswer}>{label}</Careful>;
  const next = !Ask && button(sample ? t('buttonTurn') : t('buttonAnother'), phone.another, true);

  return (
    <div className="answer" data-tone={TONES[key] ?? 'plain'} data-key={key}>
      <Trick phone={phone} part="Report" />
      {/* This element stays while its words change, so a screen reader hears each change once. */}
      <div className={key === 'typing' ? 'answer-say bubble' : 'answer-say'} role="status">
        {key === 'waiting' && <Slips ahead={(status.position ?? 1) - 1} />}
        {/* While an entry is on its way there is a signal. Only a phone without one, or a line that is down, shows the mark. */}
        {(key === 'offline' || (key === 'waiting_on_phone' && more)) && <NoSignal size={28} />}
        {(key === 'refused' || key === 'dropped') && <Cross size={26} />}
        {good && <Tick size={40} />}
        {key === 'typing'
          ? <><PixelText text={title} colour="#ffffff" cell={cellFor(title)} /><span className="bubble-dots" aria-hidden="true"><i /><i /><i /></span></>
          : <div><p className="answer-title">{title}</p>{why && !Ask && <p className="answer-line">{why}</p>}{more && !Ask && <p className="answer-line">{more}</p>}</div>}
      </div>
      {key === 'typing' && !sample && more && <p className="answer-line">{more}</p>}
      {key === 'checking' && <i className="reading" aria-hidden="true" />}
      {said && <div className="old-words" {...oldWords(phone.form.oldLanguage)}><PixelText text={said} colour="#ffffff" cell={cellFor(said)} /></div>}
      {(key === 'saved' || key === 'saved_in_browser') && job?.receipt && <Proof receipt={job.receipt as ReceiptView} fields={phone.form.fields} />}
      {entry.noted && stuck && <p className="answer-line">{t('noted')}</p>}

      {(good || key === 'undone' || sample) && next}
      {!sample && (key === 'dropped' || key === 'unknown') && phone.ended && button(t('buttonNewShop'), phone.intoNewShop, true)}
      {!sample && (key === 'refused' || (key === 'dropped' && !phone.ended)) && button(t('buttonChange'), phone.changeIt, true)}
      {!sample && key === 'unknown' && !phone.ended && answer(t('buttonRetry'), phone.askAgain, true)}
      {!sample && key === 'set_aside' && !noRoom && !twice && (entry.noted === 'there' ? next : answer(t('buttonRetry'), phone.tryAgain, true))}
      {noRoom && <><p className="answer-line">{t('newBookHint')}</p>{answer(t('buttonNewBook'), () => phone.practise(true), true)}</>}
      {!sample && key === 'conflict' && <div className="answer-pair">{answer(t('buttonTheirs'), phone.another)}{answer(t('buttonMine'), phone.keepMine, true)}</div>}
      {Ask && <Ask phone={phone} />}
      {!sample && key === 'unsure' && !Ask && !twice && (
        <div className="answer-pair">
          {entry.noted
            ? <>{button(t('buttonAnother'), phone.another)}{entry.noted === 'missing' && answer(t('buttonRetry'), phone.tryAgain)}</>
            : <>{answer(t('buttonMissing'), () => phone.note('missing'))}{answer(t('buttonThere'), () => phone.note('there'))}</>}
        </div>
      )}
      {twice && (
        <div className="undo" role="group" aria-label={t('twiceAsk')}>
          <p className="undo-ask">{t('twiceAsk')}</p>
          {entry.kind === 'add' && <p className="answer-line">{t('twiceHint')}</p>}
          <div className="answer-pair">{answer(t('buttonThere'), () => phone.note('there'))}{answer(t('buttonTwice'), phone.sendTwice)}</div>
        </div>
      )}
      {!sample && !['typing', 'saved', 'undone', 'refused', 'dropped', 'set_aside', 'conflict', 'unsure', 'read_back', 'saved_in_browser', 'old_app'].includes(key) && button(t('buttonAnother'), phone.another)}
      {phone.throwAway && <ThrowAway key={entry.id} onYes={phone.throwAway} />}
      {key === 'old_app' && button(t('buttonReload'), () => location.reload(), true)}
      {key === 'saved' && !sample && (entry.kind === 'add' || entry.kind === 'edit') && <Undo phone={phone} jobId={entry.id} />}
      <Trick phone={phone} part="Offer" />
    </div>
  );
}
