import type { ReceiptView } from '@1994/contract';
import { useState, type ReactNode } from 'react';
import type { PhoneModel } from '../../app/usePhone';
import { PixelText } from '../../desk/PixelText';
import { oldWords } from '../../words';
import { useWords } from '../../words/use';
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
/** They stand over a saved entry for a while, and it is saved all the same. */
const PAUSES = new Set<Key>(['offline', 'database_asleep', 'power_cut', 'machine_starting', 'machine_wait', 'refreshing']);
/** A code such as strange_screen is for us. Everything else is what the old program really said. */
const isCode = (reason: string) => /^[a-z0-9_]+$/.test(reason);

/** Long words take the small letters, so they stay on one line. */
const cellFor = (words: string) => (words.length > 22 ? 8 : 12);

/** The foot of the phone after Save. One fact, one next step. */
export function Answer({ phone }: { phone: PhoneModel }) {
  const { t } = useWords();
  const { status, job, entry, sample } = phone;
  const [undoing, setUndoing] = useState(false);
  if (!status || !entry) return null;
  const { key, title, more, marked } = status;
  const reason = job?.reason;
  // The browser is full. A new practice book is the only thing here that makes room.
  const unclear = key === 'unsure' || key === 'set_aside';
  const twice = phone.twice && unclear;
  const noRoom = key === 'set_aside' && phone.practising && (reason === 'storage_full' || phone.now.practice === 'full');
  // What the old program said stands on its screen. So only those who may see that read it.
  const { sees } = phone.now;
  const said = sees && key === 'refused' && reason && !isCode(reason) ? reason : undefined;
  const button = (label: string, onClick: () => void, main = false): ReactNode => <button type="button" className={main ? 'ph-main' : 'ph-second'} onClick={onClick}>{label}</button>;
  const next = button(sample ? t('buttonTurn') : t('buttonAnother'), phone.another, true);

  return (
    <div className="answer" data-tone={TONES[key] ?? 'plain'} data-key={key}>
      {/* This element stays while its words change, so a screen reader hears each change once. */}
      <div className={key === 'typing' ? 'answer-say bubble' : 'answer-say'} role="status">
        {sample && <span className="sr-only">{t('example')}. </span>}
        {key === 'waiting' && <Slips ahead={(status.position ?? 1) - 1} />}
        {/* While an entry is on its way there is a signal. Only a phone without one, or a line that is down, shows the mark. */}
        {(key === 'offline' || (key === 'waiting_on_phone' && more)) && <NoSignal size={28} />}
        {(key === 'refused' || key === 'dropped') && <Cross size={26} />}
        {TONES[key] === 'good' && <Tick size={40} />}
        {key === 'typing'
          ? <><PixelText text={title} colour="#ffffff" cell={cellFor(title)} /><span className="bubble-dots" aria-hidden="true"><i /><i /><i /></span></>
          : <div><p className="answer-title">{title}</p>{more && <p className="answer-line">{more}</p>}</div>}
        {/* The reason belongs to the refusal, so both are heard together. */}
        {said && <div className="old-words" {...oldWords(phone.form.oldLanguage)}><PixelText text={said} colour="#ffffff" cell={cellFor(said)} /></div>}
      </div>
      {key === 'typing' && !sample && more && <p className="answer-line">{more}</p>}
      {key === 'checking' && <i className="reading" aria-hidden="true" />}
      {(key === 'saved' || key === 'saved_in_browser') && !marked && job?.receipt && <Proof receipt={job.receipt as ReceiptView} fields={phone.form.fields} sent={entry.send} />}
      {entry.noted && unclear && <p className="answer-line">{t('noted')}</p>}

      {(key === 'saved' || key === 'undone' || key === 'read_back' || key === 'saved_in_browser' || (sample && key !== 'typing')) && next}
      {sample && key === 'typing' && next}
      {!sample && (key === 'dropped' || key === 'unknown') && phone.ended && button(t('buttonNewShop'), phone.intoNewShop, true)}
      {!sample && (key === 'refused' || (key === 'dropped' && !phone.ended)) && button(t('buttonChange'), phone.changeIt, true)}
      {!sample && key === 'unknown' && !phone.ended && button(t('buttonRetry'), phone.askAgain, true)}
      {!sample && sees && key === 'set_aside' && !noRoom && !twice && (entry.noted === 'there' ? next : button(t('buttonRetry'), phone.tryAgain, true))}
      {noRoom && <><p className="answer-line">{t('newBookHint')}</p>{button(t('buttonNewBook'), () => phone.practise(true), true)}</>}
      {!sample && key === 'conflict' && <div className="answer-pair">{entry.kind === 'edit' && button(t('buttonTheirs'), phone.another)}{entry.kind === 'edit' ? button(t('buttonMine'), phone.keepMine, true) : next}</div>}
      {!sample && !sees && unclear && button(t('buttonAnother'), phone.another, true)}
      {!sample && sees && key === 'unsure' && !entry.noted && !twice && <div className="answer-pair">{button(t('buttonMissing'), () => phone.note('missing'))}{button(t('buttonThere'), () => phone.note('there'))}</div>}
      {!sample && sees && twice && (
        <div className="undo" role="group" aria-label={t('twiceAsk')}>
          <p className="undo-ask">{t('twiceAsk')}</p>
          {entry.kind === 'add' && <p className="answer-line">{t('twiceHint')}</p>}
          <div className="answer-pair">{button(t('buttonThere'), () => phone.note('there'))}{button(t('buttonTwice'), phone.sendTwice)}</div>
        </div>
      )}
      {!sample && sees && key === 'unsure' && entry.noted && !twice && <div className="answer-pair">{button(t('buttonAnother'), phone.another)}{entry.noted === 'missing' && button(t('buttonRetry'), phone.tryAgain)}</div>}
      {!sample && !['typing', 'saved', 'undone', 'refused', 'dropped', 'set_aside', 'conflict', 'unsure', 'read_back', 'saved_in_browser', 'old_app'].includes(key) && button(t('buttonAnother'), phone.another)}
      {phone.throwAway && <ThrowAway key={entry.id} onYes={phone.throwAway} />}
      {key === 'old_app' && button(t('buttonReload'), () => location.reload(), true)}
      {/* Only an entry that was added can be taken back. While it waits, the machine can start or the line can break, and that does not end it. */}
      {(key === 'saved' || (undoing && PAUSES.has(key))) && !sample && !marked && entry.kind === 'add' && <Undo key={entry.id} phone={phone} jobId={entry.id} onOpen={setUndoing} />}
    </div>
  );
}
