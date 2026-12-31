import { PRACTICE_LABEL, practiceSize, type Why } from '.';
import { NOTICES } from './notices';
import './offer.css';

export interface PracticeOfferProps {
  loading?: boolean;
  /** Why it did not start. broken = anything else, such as a file that did not come. */
  problem?: Why | 'broken';
  onStart: () => void;
  /** Throws the damaged book away and starts with the first one. */
  onNewBook: () => void;
}

const WORDS: Record<NonNullable<PracticeOfferProps['problem']>, string> = {
  damaged: 'Your practice book is damaged, so nothing is typed into it.',
  open_elsewhere: 'It is open in another tab.',
  full: 'This browser has no room to keep it.',
  closed: 'This browser does not let us keep anything.',
  broken: 'It did not start.',
};

/** Nothing of the practice copy is fetched before the tap on this button, and the button says how much that is. */
export function PracticeOffer({ loading, problem, onStart, onNewBook }: PracticeOfferProps) {
  const again = problem === 'damaged';
  return (
    <section className="offer" aria-labelledby="offer-name">
      <h2 id="offer-name">{PRACTICE_LABEL}</h2>
      <p>The real old program, on this device. No shop gets what you type.</p>
      <p className="offer-problem" role="status">{problem && WORDS[problem]}</p>
      <button type="button" disabled={loading} onClick={again ? onNewBook : onStart}>
        {loading ? 'Loading' : again ? 'Start a new book' : problem ? 'Try again' : `Start practice, ${practiceSize}`}
      </button>
      <p className="offer-notices">
        {NOTICES.map(({ name, licence, text, source }) => <span key={name}>{name}: <a href={text}>{licence}</a>, <a href={source}>source</a></span>)}
      </p>
    </section>
  );
}
