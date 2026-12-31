// The line to the copy of the old program in this browser. It has the same face as the line to the cloud, so the page
// around it stays the same. Loaded only after somebody tapped on the offer.
import type { Form } from '@1994/contract';
import { clearPractice, openPractice, whyNot, type Practice } from '../local';
import { forPractice } from '../local/sccv';
import { initial, receive } from '../phone/store';
import type { Mine, Session } from '../session';
import type { Line, NowStore } from './now';
import { withPage } from './withPage';

interface Options { session: Session; now: NowStore; form: Form; newBook?: boolean; open?: typeof openPractice; clear?: typeof clearPractice }

const cannot = () => Promise.reject(Error('The practice copy cannot do this'));

export async function openPracticeLine({ session, now, form: whole, newBook, open = openPractice, clear = clearPractice }: Options): Promise<Line> {
  const form = forPractice(whole);
  now.set({ form });
  let practice: Practice | undefined;
  try {
    if (newBook) { await clear(); session.empty(); now.set({ mine: [] }); }
    practice = await open({
      onEvent(event) {
        const page = receive(now.get().page ?? initial(event.shopId), event, Date.now());
        now.set({ ...withPage(now.get(), page, form), shopId: event.shopId, ...(practice && { stored: practice.stored() }) });
      },
    });
  } catch (error) {
    throw Object.assign(Error('The practice copy did not start', { cause: error }), { why: whyNot(error) });
  }
  const book = practice;

  async function send(entry: Mine) {
    try {
      const { problem } = await book.save(entry.send, entry.id);
      // The page checks the same rules before. This is the second wall, and it says no without typing.
      if (problem) now.set({ failed: new Map(now.get().failed).set(entry.id, problem.code) });
      session.sent(entry.id);
      session.mark(entry.id, { taken: true, shopId: book.shopId });
      now.set({ mine: session.mine(), practice: 'open' });
    } catch (error) {
      const why = whyNot(error);
      if (why !== 'full' && why !== 'closed') throw error;
      now.set({ practice: why });
    }
  }

  now.set({ practice: 'open', shop: true, shopId: book.shopId, stored: book.stored() });
  // Written while it was still starting, or when the page was closed too early.
  for (const entry of session.waiting()) await send(entry);
  return {
    send, ask: cannot, look: book.look, close: book.close, files: book.files,
    async cut() {
      now.set({ cut: 'asked' });
      try { await book.cut(); now.set({ cut: 'ready' }); } catch (error) { now.set({ cut: 'failed' }); throw error; }
    },
    takeKeyboard: cannot, find: cannot, previewUndo: cannot, undo: cannot, restore: cannot, keepMine: cannot,
    giveKeyboard: () => undefined, press: () => undefined, again: () => undefined, read: async () => undefined,
  };
}
