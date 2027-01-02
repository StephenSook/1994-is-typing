import { practiceSize } from '.';
import type { NotStarted } from '../app/now';
import type { Key } from '../words';
import { Careful } from '../phone/view/Careful';
import { useWords } from '../words/use';
import { NOTICES } from './notices';
import './offer.css';

export interface PracticeOfferProps {
  /** Why there is no computer in the cloud. */
  why?: string;
  /** Why the copy did not start, after a tap. */
  problem?: NotStarted;
  /** `newBook` throws the damaged one away. */
  onStart: (newBook?: boolean) => void;
}

const WORDS = {
  damaged: 'practiceDamaged', open_elsewhere: 'practiceElsewhere', full: 'practiceNoRoom', closed: 'practiceClosed', broken: 'practiceBroken',
} as const satisfies Record<NotStarted, Key>;

/** Stands on the dark glass. Nothing of the practice copy is fetched before the tap, and the button says how much that is. */
export function PracticeOffer({ why, problem, onStart }: PracticeOfferProps) {
  const { t } = useWords();
  const newBook = problem === 'damaged' || problem === 'full';
  return (
    <div className="offer">
      {why && <h2>{why}</h2>}
      <p role="status">{problem ? [t(WORDS[problem]), newBook ? t('newBookHint') : ''].filter(Boolean).join(' ') : t('practiceOffer')}</p>
      {newBook
        ? <Careful what={problem} className="offer-start" onAnswer={(e) => { e.stopPropagation(); onStart(true); }}>{t('buttonNewBook')}</Careful>
        : <button type="button" className="offer-start" onClick={(e) => { e.stopPropagation(); onStart(false); }}>{/* Nobody can know if the other tab sleeps, so the person takes the book over: startPractice.ts. */ problem === 'open_elsewhere' ? t('useHere') : problem ? t('buttonRetry') : t('buttonPractice', { count: practiceSize })}</button>}
      <p className="offer-notices">
        {NOTICES.map(({ name, licence, text, source }) => (
          <span key={name}><bdi>{name}</bdi>: <a href={text}>{licence}</a>, <a href={source}>{t('source')}</a></span>
        ))}
      </p>
    </div>
  );
}
