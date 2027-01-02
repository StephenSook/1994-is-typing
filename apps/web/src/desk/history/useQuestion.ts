import { useState } from 'react';
import type { Now } from '../../app/now';
import { stands, type Question } from './asked';

/** One question of the page. It ends by itself when anything is not the same any more, and it never comes back. */
export function useQuestion(now: Now) {
  const [q, setQ] = useState<Question>();
  const [over, setOver] = useState(false);
  const at = q && stands(q, now);
  if (at === 'no') { setQ(undefined); setOver(true); }
  return {
    q: at === 'no' ? undefined : q,
    /** A yes cannot go out now. */
    waits: at === 'waits',
    /** The last question ended because something changed. */
    over: over || at === 'no',
    put(next: Question | undefined) { if (next) { setQ(next); setOver(false); } },
    leave() { setQ(undefined); setOver(false); },
  };
}
