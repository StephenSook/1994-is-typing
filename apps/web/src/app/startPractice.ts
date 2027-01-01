import type { Session } from '../session';
import { letGo } from './letGo';
import { atRest, type NotStarted, type NowStore } from './now';
import type { Connect, Practise } from './useLine';

const why = (error: unknown) => (error instanceof Error && 'why' in error ? (error.why as NotStarted) : 'broken');

interface Options {
  now: NowStore; session: Session; practise: Practise; newBook: boolean;
  /** Gives up the line that there is, and opens another one. */
  leave: () => void;
  open: (how: Connect, who: Session) => Promise<unknown>;
  /** Back to the computer in the cloud, when this page knows one. */
  cloud?: () => Promise<unknown>;
}

/** The copy in this browser takes the place of the computer in the cloud. Only after a tap, so it comes after the first screen. */
export function startPractice({ now, session, practise, newBook, leave, open, cloud }: Options) {
  const own = session.practice();
  const { link } = now.get();
  const blank = { shopId: undefined, askedAt: undefined, quietFrom: undefined, typed: undefined, cut: undefined, lostAt: undefined, form: undefined, stored: undefined };
  leave();
  now.set({ ...atRest(true, own.mine(), 0), ...letGo(now.get()), ...blank, link: 'opening', phone: { mode: 'practice' }, practice: 'starting', askedAt: Date.now() });
  // It did not start, or its book is gone. Either way nothing that it said stays on the page.
  const onGone = (error: unknown) => {
    console.warn(error);
    leave();
    now.set({ ...atRest(!!cloud, session.mine(), session.toGo()), ...letGo(now.get()), ...blank, link, practice: why(error) });
    if (cloud) cloud().catch(() => undefined);
  };
  open((options) => practise({ ...options, newBook, onGone }), own).catch(onGone);
}
