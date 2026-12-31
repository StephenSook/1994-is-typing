import type { Field, Form, Vals } from '@1994/contract';
import { useEffect } from 'react';
import type { Reader } from '../phone/rules';
import type { Session } from '../session';
import type { Line, Now, NowStore } from './now';

interface Options { now: Now; store: NowStore; session: Session; line: () => Promise<Line>; form: Form; fields: readonly Field[]; fixed: Vals; reader: Reader; busy: boolean }

/** Sends one marked example through the real path when the old computer is ready. Once for each visitor, also after a reload. */
export function useSample({ now, store, session, line, form, fields, fixed, reader, busy }: Options) {
  const ready = !busy && now.link === 'open' && now.page?.power === 'on' && !!now.page.screen;
  useEffect(() => {
    // Somebody who already sent an entry of their own does not need to be shown how.
    const begun = () => session.sample() || session.mine().length;
    if (!ready || begun()) return;
    let left = false;
    void import('../phone/view/later').then(async ({ takeSample }) => {
      const entry = await takeSample({ session, form, fields, fixed, reader, late: () => left || begun() });
      if (!entry) return;
      store.set({ mine: session.mine() });
      return line().then((l) => l.send(entry));
    }).catch((error: unknown) => console.warn(error));
    return () => { left = true; };
  }, [ready, session, store, line, form, fields, fixed, reader]);
}
