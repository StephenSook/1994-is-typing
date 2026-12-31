import { useState } from 'react';
import { purr } from '../words';
import './purr.css';

/** Counts the times the cat was touched, and shows one small purr for each. */
export function usePurr(onPet?: () => void) {
  const [times, setTimes] = useState(0);
  const pet = () => { setTimes((n) => n + 1); onPet?.(); };
  return [pet, times > 0 && <span key={times} className="purr" aria-hidden="true">{purr}</span>] as const;
}
