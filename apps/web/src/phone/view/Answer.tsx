import type { ReceiptView } from '@1994/contract';
import { useState, type ReactNode } from 'react';
import { isEmpty } from '../../app/entry';
import type { PhoneModel } from '../../app/usePhone';
import { PixelText } from '../../desk/PixelText';
import { Trick } from '../../extras/trick';
import { oldWords } from '../../words';
import { useWords } from '../../words/use';
import { Careful } from './Careful';
import { Cross, Slips, Tick } from './marks';
import { NoSignal } from './NoSignal';
import { Proof } from './Proof';
import { oldSaid } from './Spoken';
import { ThrowAway } from './ThrowAway';
import { Undo } from './Undo';

type Tone = 'plain' | 'old' | 'good' | 'warn' | 'stop';
type Key = NonNullable<PhoneModel['status']>['key'];
const TONES: Partial<Record<Key, Tone>> = {
  typing: 'old', saved: 'good', saved_in_browser: 'good', read_back: 'good', refused: 'stop', conflict: 'warn', unsure: 'warn', set_aside: 'warn',
  unknown: 'warn', power_cut: 'warn', waiting_on_phone: 'warn', offline: 'warn', dropped: 'warn', old_app: 'warn',
};
/** From these it can still become Saved, or come back from it, by itself. So the place of Undo stays free, and nothing moves under a finger. */
const KEEPS = new Set<Key>(['waiting_on_phone', 'offline', 'waiting', 'checking', 'refreshing', 'saved', 'saved_at', 'undone', 'undone_at', 'machine_starting', 'machine_wait', 'database_asleep', 'power_cut', 'line_paused', 'keyboard_taken', 'idle']);
/** Long words take the small letters, so they stay on one line. */
const cellFor = (words: string) => (words.length > 22 ? 8 : 12);

/** The foot of the phone after Save. One fact, one next step. */
export function Answer({ phone }: { phone: PhoneModel }) {
  const { t } = useWords();
  const { status, job, entry, sample } = phone;
  const [undoing, setUndoing] = useState(false);
  if (!status || !entry) return null;
  const { key, title, why, more, marked, link } = status;
  const Ask = phone.now.question?.under(entry.id);
  const reason = job?.reason;
  const good = TONES[key] === 'good';
  // Its shop is over, and nobody knows a good end of it. Nothing of that shop can be asked or seen any more, so its words go to the shop of now, or it is deleted.
  const over = phone.ended && !sample && ['dropped', 'unknown', 'refused', 'set_aside', 'conflict', 'unsure'].includes(key);
  // The browser is full. A new practice book is the only thing here that makes room.
  const unclear = key === 'unsure' || key === 'set_aside';
  const twice = !sample && phone.twice && unclear;
  const noRoom = key === 'set_aside' && phone.practising && (reason === 'storage_full' || phone.now.practice === 'full');
  const { sees } = phone.now;
  const said = oldSaid(phone);
  // One open question, one green button: its own. What leads away from it comes back when it is answered.
  const look = (main: boolean) => (main && !Ask ? 'ph-main' : 'ph-second');
  const button = (label: string, onClick: () => void, main = false): ReactNode => <button type="button" className={look(main)} onClick={onClick}>{label}</button>;
  /** An answer after which something is typed or given up. Each time the entry is in another state it is another question. */
  const answer = (label: string, onAnswer: () => void, main = false): ReactNode => <Careful what={`${entry.id} ${key} ${job?.stateVersion} ${entry.noted} ${twice}`} className={look(main)} onAnswer={onAnswer}>{label}</Careful>;
  const adds = !sample && entry.kind === 'add';
  const undoes = adds && !marked && (undoing ? key === 'saved' || key === 'saved_at' || key === 'refreshing' : key === 'saved' && !link);
  const next = !Ask && button(sample ? t('buttonTurn') : t('buttonAnother'), phone.another, true);

  return (
    <div className="answer" data-tone={TONES[key] ?? 'plain'} data-key={key}>
      <Trick phone={phone} part="Report" />
      <div className={key === 'typing' ? 'answer-say bubble' : 'answer-say'}>
        {sample && <span className="sr-only">{t('example')}. </span>}
        {key === 'waiting' && <Slips ahead={(status.position ?? 1) - 1} />}
        {/* While an entry is on its way there is a signal. Only a phone without one, or a line that is down, shows the mark. */}
        {(key === 'offline' || (key === 'waiting_on_phone' && more)) && <NoSignal size={28} />}
        {(key === 'refused' || key === 'dropped') && <Cross size={26} />}
        {good && <Tick size={40} />}
        {key === 'typing'
          ? <><PixelText text={title} colour="#ffffff" cell={cellFor(title)} /><span className="bubble-dots" aria-hidden="true"><i /><i /><i /></span></>
          : <div><p className="answer-title">{title}</p>{why && !Ask && <p className="answer-line">{why}</p>}{more && !Ask && <p className="answer-line">{more}</p>}{link && <p className="answer-line">{link}</p>}</div>}
        {said && <div className="old-words" {...oldWords(phone.form.oldLanguage)}><PixelText text={said} colour="#ffffff" cell={cellFor(said)} /></div>}
      </div>
      {key === 'typing' && !sample && more && <p className="answer-line">{more}</p>}
      {key === 'checking' && <i className="reading" aria-hidden="true" />}
      {(key === 'saved' || key === 'saved_at' || key === 'saved_in_browser') && job?.receipt && <Proof receipt={job.receipt as ReceiptView} form={phone.form} sent={entry.send} />}
      {entry.noted && unclear && !over && <p className="answer-line">{t('noted')}</p>}

      {(good || key === 'saved_at' || key === 'undone' || key === 'undone_at' || sample) && next}
      {/* A wish like an undo has no words that another shop could take. */}
      {over && entry.of === undefined && button(t('buttonNewShop'), phone.intoNewShop, true)}
      {over && button(t('buttonAnother'), phone.another)}
      {!sample && !over && (key === 'refused' || key === 'dropped') && button(t('buttonChange'), phone.changeIt, true)}
      {!sample && status.shopSilent && key !== 'unknown' && button(t('buttonRetry'), phone.askNow, true)}
      {!sample && key === 'unknown' && !phone.ended && answer(t('buttonRetry'), phone.askAgain, true)}
      {!sample && sees && key === 'set_aside' && !over && !noRoom && !twice && (entry.noted === 'there' ? next : answer(t('buttonRetry'), phone.tryAgain, true))}
      {noRoom && <><p className="answer-line">{t('newBookHint')}</p>{answer(t('buttonNewBook'), () => phone.practise(true), true)}</>}
      {!sample && !over && key === 'conflict' && <div className="answer-pair">{entry.kind === 'edit' && answer(t('buttonTheirs'), phone.another)}{entry.kind === 'edit' ? button(t('buttonChange'), phone.changeIt, true) : next}</div>}
      {Ask && <Ask phone={phone} />}
      {!sample && !over && !sees && unclear && !Ask && button(t('buttonAnother'), phone.another, true)}
      {!sample && !over && sees && key === 'unsure' && !Ask && !twice && (
        <div className="answer-pair">
          {entry.noted
            ? <>{button(t('buttonAnother'), phone.another)}{entry.noted === 'missing' && answer(t('buttonRetry'), phone.tryAgain)}</>
            : <>{answer(t('buttonMissing'), () => phone.note('missing'))}{answer(t('buttonThere'), () => phone.note('there'))}</>}
        </div>
      )}
      {sees && twice && !over && (
        <div className="undo" role="group" aria-label={t('twiceAsk')}>
          <p className="undo-ask">{t('twiceAsk')}</p>
          {entry.kind === 'add' && <p className="answer-line">{t('twiceHint')}</p>}
          <div className="answer-pair">{answer(t('buttonThere'), () => phone.note('there'))}{answer(t('buttonTwice'), phone.sendTwice)}</div>
        </div>
      )}
      {!sample && !over && !['typing', 'saved', 'saved_at', 'undone', 'undone_at', 'refused', 'dropped', 'set_aside', 'conflict', 'unsure', 'read_back', 'saved_in_browser', 'old_app'].includes(key) && button(t('buttonAnother'), phone.another)}
      {phone.throwAway && <ThrowAway key={entry.id} onYes={phone.throwAway} />}
      {key === 'old_app' && isEmpty(phone.draft) && button(t('buttonReload'), () => location.reload(), true)}
      {/* Only an entry that was added can be taken back. While it waits the line can break, and that does not end it. What the page let go of is over. */}
      {undoes && <Undo key={`${entry.id} ${phone.now.gone}`} phone={phone} jobId={entry.id} onOpen={setUndoing} />}
      {!undoes && adds && KEEPS.has(key) && !phone.throwAway && !phone.practising && <span className="ph-quiet undo-kept" aria-hidden="true">{t('buttonUndo')}</span>}
      <Trick phone={phone} part="Offer" />
    </div>
  );
}
