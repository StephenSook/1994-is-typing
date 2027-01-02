import { useEffect, useRef, useState } from 'react';
import { useWords } from '../../words/use';
import type { Counted } from './count';
import type { Words } from './words';

interface Props { words: Words['t']; seconds: () => number; counted: () => Pick<Counted, 'keys' | 'wrong'>; onStop: () => void }

/** What was counted until now, and the way out. */
export function Counters({ words: t, seconds, counted, onStop }: Props) {
  const { number } = useWords();
  const look = () => ({ seconds: Math.floor(seconds()), keys: counted().keys, wrong: counted().wrong });
  const [now, setNow] = useState(look);
  // The page around it is drawn again with each picture of the old screen, and that must not hold the clock up.
  const latest = useRef(look);
  useEffect(() => { latest.current = look; });
  useEffect(() => { const timer = setInterval(() => setNow(latest.current()), 200); return () => clearInterval(timer); }, []);
  return (
    <div className="vs-count">
      <dl>
        <div><dt>{t('seconds')}</dt><dd data-count="seconds">{number(now.seconds)}</dd></div>
        <div><dt>{t('keys')}</dt><dd data-count="keys">{number(now.keys)}</dd></div>
        <div><dt>{t('wrong')}</dt><dd data-count="wrong">{number(now.wrong)}</dd></div>
      </dl>
      <button type="button" className="vs-quiet" onClick={onStop}>{t('stop')}</button>
    </div>
  );
}
