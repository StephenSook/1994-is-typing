import type { Session } from '../session';
import { emptied } from '../phone/page';
import { atRest, letGo, practising, type NotStarted, type NowStore } from './now';
import { ran } from './useClock';
import type { Connect, Practise } from './useLine';

const why = (error: unknown) => (error instanceof Error && 'why' in error ? (error.why as NotStarted | undefined) : 'broken');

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
  // The file came late, and another tab works by now.
  if (!now.get().working) return;
  const own = session.practice();
  // The page just said that the copy is open in another tab, and the person wants it here. That tab can be asleep for days, so nobody waits for it.
  const take = now.get().practice === 'open_elsewhere';
  const { link, page, shopId } = now.get();
  // It can be the second copy in a row.
  const left = practising(now.get()) ? now.get().left : { page: page && emptied(page), shopId };
  const blank = { page: null, shopId: undefined, askedAt: undefined, quietFrom: undefined, typed: undefined, cut: undefined, lostAt: undefined, form: undefined, stored: undefined };
  leave();
  now.set({ ...atRest(true, own.mine(), 0), ...letGo(now.get()), ...blank, left, link: 'opening', phone: { mode: 'practice' }, practice: 'starting', valuesShown: true, askedAt: ran() });
  // It did not start, or its book is gone. Either way nothing that it said stays on the page.
  const onGone = (error: unknown) => {
    console.warn(error);
    if (!now.get().working) return;
    leave();
    now.set({ ...atRest(!!cloud, session.mine(), session.toGo()), ...letGo(now.get()), ...blank, ...left, left: undefined, link, practice: why(error) });
    if (cloud) cloud().catch(() => undefined);
  };
  open((options) => practise({ ...options, newBook, take, onGone }), own).catch(onGone);
}
