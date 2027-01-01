// The line to the copy of the old program in this browser. It has the same face as the line to the cloud, so the page
// around it stays the same. Loaded only after somebody tapped on the offer.
import type { Form } from '@1994/contract';
import { clearPractice, openPractice, whyNot, type Practice } from '../local';
import { forPractice } from '../local/sccv';
import { openTricks } from '../local/tricks';
import { Ask } from '../phone/view/Ask';
import { initial, receive } from '../phone/store';
import type { Mine, Session } from '../session';
import { jobOf, type Line, type Now, type NowStore } from './now';
import { withPage } from './withPage';

interface Options { session: Session; now: NowStore; form: Form; newBook?: boolean; onGone?: (error: unknown) => void; open?: typeof openPractice; clear?: typeof clearPractice }

/** What the copy knows besides its messages: the entries that are kept with their receipt, and what a person has to decide. */
const known = (practice: Practice) => {
  const question = practice.question();
  /** Not while somebody writes, or looks at an entry that waits for nothing. */
  const up: NonNullable<Now['question']>['up'] = (at, shown, begun) => {
    const id = question?.id;
    return id !== shown?.id && at.mine.some((m) => m.id === id) && (shown ? jobOf(at, shown.id)?.state === 'waiting' : !begun) ? id : undefined;
  };
  return { stored: practice.stored(), question: question && { id: question.id, kept: !!question.files, usable: question.usable, Ask, up } };
};

/** Changes with each new book, so that the other tabs hear of it. */
const BOOK = 'book';
const cannot = () => Promise.reject(Error('The practice copy cannot do this'));

export async function openPracticeLine({ session, now, form: whole, newBook, onGone, open = openPractice, clear = clearPractice }: Options): Promise<Line> {
  const form = forPractice(whole);
  now.set({ form });
  let practice: Practice | undefined;
  // Another tab began a new book, or this one was asleep and heard nothing of it. Then the answers here are about a book that is gone.
  const look = () => { if (document.visibilityState === 'visible') void practice?.check(); };
  const heard = ({ key }: StorageEvent) => { if (key?.endsWith(`:${BOOK}`)) void practice?.check(); };
  const tricks = openTricks({ meddle: (id, hand) => practice?.meddle(id, hand), cut });
  const stopLooking = () => { document.removeEventListener('visibilitychange', look); window.removeEventListener('storage', heard); };
  try {
    if (newBook) { await clear(); session.empty(); session.keepSetting(BOOK, crypto.randomUUID()); now.set({ mine: [] }); }
    practice = await open({
      onGone() { stopLooking(); onGone?.(Object.assign(Error('Another tab threw the practice book away'), { why: 'open_elsewhere' })); },
      onEvent(event) {
        const page = receive(now.get().page ?? initial(event.shopId), event, Date.now());
        now.set({ ...withPage(now.get(), page, form), shopId: event.shopId, ...(practice && known(practice)) });
        tricks.hears(event);
      },
    });
  } catch (error) {
    throw Object.assign(Error('The practice copy did not start', { cause: error }), { why: whyNot(error) });
  }
  const book = practice;
  document.addEventListener('visibilitychange', look);
  window.addEventListener('storage', heard);

  async function cut() {
    now.set({ cut: 'asked' });
    try { await book.cut(); now.set({ cut: 'ready' }); } catch (error) { now.set({ cut: 'failed' }); throw error; }
  }
  async function send(entry: Mine) {
    // The example of the page goes in by itself. A trick is only for what the visitor sends.
    if (!entry.sample) tricks.sends(entry.id);
    try {
      const { problem } = await book.save(entry.send, entry.id);
      // The page checks the same rules before. This is the second wall, and it says no without typing.
      if (problem) now.set({ failed: new Map(now.get().failed).set(entry.id, problem.code) });
      session.sent(entry.id);
      session.mark(entry.id, { taken: true, shopId: book.shopId });
      now.set({ mine: session.mine(), practice: 'open' });
    } catch (error) {
      const why = whyNot(error);
      // The page has left this book. The entry is written down and goes into the next one.
      if (why === 'open_elsewhere') return;
      if (why !== 'full' && why !== 'closed') throw error;
      now.set({ practice: why });
    }
  }

  now.set({ practice: 'open', shop: true, shopId: book.shopId, ...known(book) });
  // Written while it was still starting, or when the page was closed too early.
  for (const entry of session.waiting()) await send(entry);
  return {
    send, ask: cannot, look: book.look, close() { stopLooking(); book.close(); }, files: book.files,
    cut, tricks: tricks.face, choose: book.choose,
    takeKeyboard: cannot, find: cannot, previewUndo: cannot, undo: cannot, restore: cannot,
    // The same entry under its own number. The copy looks first whether it can be in the book already.
    keepMine: async (entry) => { await send(entry); return entry.id; },
    giveKeyboard: () => undefined, press: () => undefined, again: () => undefined, read: async () => true,
  };
}
