import type { GuestShop } from '@1994/contract';
import { useState, type ReactNode } from 'react';
import type { Session } from '../session';
import { Card, HomeLink } from '../side/Card';
import type { Said } from '../words/use';
import { unsentWords } from '../phone/left';
import { isGone } from './invitation';

interface Props {
  words: Said;
  invitation: string | null;
  session: Pick<Session, 'shop' | 'unsent' | 'lasting' | 'join'>;
  /** Uses the invitation up. Null when this build has no address of a shop. */
  ask: ((invitation: string) => Promise<GuestShop>) | null;
  /** The browser is in the other shop now. */
  onIn: () => void;
}

/** Asks first. Nothing leaves this browser before the tap. */
export function Join({ words, invitation, session, ask, onIn }: Props) {
  const { t } = words;
  const [step, setStep] = useState<'ask' | 'joining' | 'gone' | 'again' | 'full'>('ask');
  const say = (title: string, more?: ReactNode, action?: ReactNode) => <Card words={words} title={title} action={action}>{more}</Card>;
  const home = <HomeLink quiet>{t('buttonHome')}</HomeLink>;

  if (import.meta.env.MODE === 'pages') return say(t('notConnected'), <p>{t('practiceOffer')}</p>, <HomeLink>{t('practiceCopy')}</HomeLink>);
  if (!invitation) return say(t('joinNone'), <p>{t('joinNoneHint')}</p>, <HomeLink>{t('buttonHome')}</HomeLink>);
  if (!ask) return say(t('notConnected'), <p>{t('practiceOffer')}</p>, <HomeLink>{t('practiceCopy')}</HomeLink>);
  // An invitation works once. In a window that forgets everything it would be used up for nothing.
  if (!session.lasting) return say(t('practiceClosed'), undefined, <HomeLink>{t('buttonHome')}</HomeLink>);
  if (step === 'gone') return say(t('joinGone'), <p>{t('joinGoneHint')}</p>, <HomeLink>{t('buttonHome')}</HomeLink>);
  if (step === 'full') return say(t('phoneFull'), undefined, <HomeLink>{t('buttonHome')}</HomeLink>);

  const join = async () => {
    setStep('joining');
    try {
      if (session.join(await ask(invitation))) onIn();
      else setStep('full');
    } catch (error) {
      setStep(isGone(error) ? 'gone' : 'again');
    }
  };
  const busy = step === 'joining';
  const unsent = unsentWords(session.unsent(), t);
  return say(
    step === 'again' ? t('didNotWork') : t('invitedAsk'),
    <>
      {session.shop() && <p>{t('joinLeaves')}</p>}
      <p>{t('joinGoes')}</p>
      {unsent && <p className="side-unsent">{unsent}. {t('joinStays')}</p>}
    </>,
    <>
      <button type="button" className="side-main" disabled={busy} onClick={() => void join()}>{t(busy ? 'joining' : step === 'again' ? 'buttonRetry' : 'invitedJoin')}</button>
      {!busy && home}
    </>,
  );
}
