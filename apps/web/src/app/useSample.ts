import type { Field, Form } from '@1994/contract';
import { useEffect } from 'react';
import type { Reader } from '../phone/rules';
import { laterParts } from '../phone/view/useLater';
import type { Session } from '../session';
import type { Line, Now, NowStore } from './now';

interface Options { now: Now; store: NowStore; session: Session; line: () => Promise<Line>; form: Form; fields: readonly Field[]; reader: Reader; busy: boolean }

/** Sends one marked example through the real path when the old computer is ready. Once for each visitor, also after a reload. */
export function useSample({ now, store, session, line, form, fields, reader, busy }: Options) {
  const ready = !busy && now.link === 'open' && now.page?.power === 'on' && !!now.page.screen;
  useEffect(() => {
    // Somebody who already sent an entry of their own does not need to be shown how.
    const begun = () => session.sample() || session.mine().length;
    if (!ready || begun()) return;
    let left = false;
    void laterParts().then((later) => later.takeSample({ session, store, line, form, fields, reader, late: () => left || begun() })).catch(console.warn);
    return () => { left = true; };
  }, [ready, session, store, line, form, fields, reader]);
}

/** The sample already waits for the later parts. Leave the form first in a practice book. */
export function Sample(options: Options) {
  useSample(options);
  return null;
}
