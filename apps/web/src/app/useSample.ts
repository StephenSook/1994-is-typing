import type { Field, Form, Vals } from '@1994/contract';
import { useEffect } from 'react';
import { check, type Reader } from '../phone/rules';
import type { Mine, Session } from '../session';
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
    void import('../phone/view/later').then(({ exampleFor }) => {
      // The person can have begun, or the shop can have gone, while this was on its way.
      if (left || begun()) return;
      const values = exampleFor(form, fields, 0, reader);
      const send = { ...fixed, ...Object.fromEntries(fields.filter((f) => values[f.key]).map((f) => [f.key, check(f, form.text, values[f.key]!, reader).send ?? ''])) };
      const entry: Mine = { id: crypto.randomUUID(), kind: 'add', formId: form.id, formVersion: form.version, values, send, sample: true };
      // The mark comes first. A page that is closed right here has then sent none, never two.
      if (!session.keepSample(entry.id) || !session.remember(entry)) return;
      store.set({ mine: session.mine() });
      return line().then((l) => l.send(entry));
    }).catch((error: unknown) => console.warn(error));
    return () => { left = true; };
  }, [ready, session, store, line, form, fields, fixed, reader]);
}
