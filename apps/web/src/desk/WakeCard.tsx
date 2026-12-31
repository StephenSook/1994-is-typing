import { practising, type Now } from '../app/now';
import { useWords } from '../words/use';

const SHOWN = 60;

/** One square for each second that has really gone by. It has no end mark, because nobody knows the end. */
export function WakeCard({ now, seconds }: { now: Now; seconds?: number }) {
  const { t } = useWords();
  // The copy in this browser has no such steps. It says how long it takes, and that is all it knows.
  const steps = practising(now) ? [] : [['stepShop', now.shop], ['stepMachine', !!now.page && !now.page.needSnapshot], ['stepProgram', !!now.page?.screen && now.cut === undefined]] as const;
  return (
    <div className="wake">
      <h2>{t(practising(now) ? 'practiceStarting' : 'machine_starting')}</h2>
      {seconds !== undefined && <p>{t('soFar', { count: seconds })}</p>}
      <div className="wake-seconds" aria-hidden="true">{Array.from({ length: Math.min(seconds ?? 0, SHOWN) }, (_, i) => <i key={i} />)}</div>
      {steps.length > 0 && <ul>{steps.map(([key, done]) => <li key={key} data-done={done || undefined}>{t(key)}{!done && <span className="sr-only"> ({t('notYet')})</span>}</li>)}</ul>}
    </div>
  );
}
