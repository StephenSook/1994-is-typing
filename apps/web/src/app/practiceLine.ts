// The line to the copy of the old program in this browser. It has the same face as the line to the cloud, so the page
// around it stays the same. Loaded only after somebody tapped on the offer.
import type { Form } from '@1994/contract';
import { stands, told as tell, yes, type Question } from '../desk/history/asked';
import { clearPractice, openPractice, whyNot, type Practice } from '../local';
import { forPractice } from '../local/sccv';
import { openTricks } from '../local/tricks';
import { wordsOf } from '../local/words';
import { fits } from '../phone/match';
import { initial, receive } from '../phone/store';
import { Ask } from '../phone/view/Ask';
import { UNKNOWN, type Mine, type Session } from '../session';
import { jobOf, told, type Line, type Now, type NowStore } from './now';
import { withPage } from './withPage';

interface Options { session: Session; now: NowStore; form: Form; newBook?: boolean; take?: boolean; onGone?: (error: unknown) => void; onError?: (error: unknown) => void; open?: typeof openPractice; clear?: typeof clearPractice }

/** What the copy knows besides its messages: the entries that are kept with their receipt, and what a person has to decide. */
const known = (practice: Practice, now: NowStore) => {
  const question = practice.question();
  const lost = practice.lost();
  const states = (at: Now, id: string | undefined) => (id === undefined ? undefined : jobOf(at, id)?.state);
  /** The entry that was typed when it was found. Nobody has to have been typing, and another tab can have saved that entry since. */
  const typed = (at: Now) => (states(at, question?.id) === 'unsure' ? question?.id : undefined);
  /** The question is about the book. So it stands under that entry, under every one that waits for the answer, and when there is no such entry, under any. */
  const under: NonNullable<Now['question']>['under'] = (shown) => {
    const at = now.get();
    const id = typed(at);
    return id === undefined || id === shown || states(at, shown) === 'waiting' ? Ask : undefined;
  };
  /** Not while somebody writes, or looks at an entry that waits for nothing. */
  const up: NonNullable<Now['question']>['up'] = (at, shown, begun) => {
    const id = typed(at) ?? at.mine.find((m) => states(at, m.id) === 'waiting')?.id;
    return id !== shown?.id && at.mine.some((m) => m.id === id) && (shown ? typed(at) && states(at, shown.id) === 'waiting' : !begun) ? id : undefined;
  };
  const fate: Now['fate'] = (id, lang) => {
    const words = () => wordsOf(lang, () => { now.set({}); });
    const how = lost.get(id);
    if (how) return { title: words()[how] };
    return jobOf(now.get(), id)?.reason === 'same_words' ? { why: words().same } : undefined;
  };
  return { stored: practice.stored(), fate, question: question && { number: question.number, kept: !!question.files, usable: question.usable, under, up } };
};

/** Before a book is open, and after it is gone, nothing is known about its records. */
const NOTHING = { stored: undefined, fate: undefined, question: undefined };

/** Changes with each new book, so that the other tabs hear of it. */
const BOOK = 'book';
/** How many entries of the practice copy have no end yet. The page says so after it was loaded anew, when nothing of the copy runs: app/afterEntry.ts. */
const WAITS = 'waits';
const cannot = () => Promise.reject(Error('The practice copy cannot do this'));

export async function openPracticeLine({ session, now, form: whole, newBook, take, onGone, onError = console.error, open = openPractice, clear = clearPractice }: Options): Promise<Line> {
  const form = forPractice(whole);
  now.set({ form, ...NOTHING });
  let practice: Practice | undefined;
  // Another tab began a new book, or this one was asleep and heard nothing of it. Then the answers here are about a book that is gone.
  const look = () => { if (document.visibilityState === 'visible') void practice?.check(); };
  const heard = ({ key }: StorageEvent) => { if (key?.endsWith(`:${BOOK}`)) void practice?.check(); };
  const count = () => {
    // In every other state it is typed again, or a person is asked.
    const ends = (id: string) => practice?.stored().has(id) || jobOf(now.get(), id)?.state === 'refused';
    const waits = session.mine().filter((m) => !m.sample && m.noted !== 'there' && !ends(m.id)).length;
    if (session.setting(WAITS) !== `${waits}`) session.keepSetting(WAITS, `${waits}`);
  };
  const tricks = openTricks({ meddle: (id, hand) => practice?.meddle(id, hand), cut });
  /** The list of this phone is short. An entry that a question is about must not fall out of it, or nobody could see the question. */
  const onTheList = (from: Practice) => {
    const { id, values } = from.question() ?? {};
    if (!id || !values || session.mine().some((m) => m.id === id)) return;
    session.remember({ id, shopId: from.shopId, taken: true, kind: 'add', formId: form.id, formVersion: form.version, values, send: values });
    now.set({ mine: session.mine() });
  };
  const stopLooking = () => { document.removeEventListener('visibilitychange', look); window.removeEventListener('storage', heard); };
  try {
    if (newBook) { await clear(); session.empty(); session.keepSetting(BOOK, crypto.randomUUID()); now.set({ mine: [] }); }
    practice = await open({
      take,
      onGone(why) { stopLooking(); now.set(NOTHING); onGone?.(Object.assign(Error('The practice book is gone'), { why })); },
      onEvent(event) {
        const page = receive(now.get().page ?? { ...initial(event.shopId), local: (job) => fits(job, { ...told(now.get()), mode: 'practice' }) }, event, performance.now());
        if (practice) onTheList(practice);
        now.set({ ...withPage(now.get(), page, form), shopId: event.shopId, ...(practice && known(practice, now)) });
        if (practice && (event.t === 'snapshot' || event.t === 'job')) count();
        tricks.hears(event);
      },
    });
  } catch (error) {
    throw Object.assign(Error('The practice copy did not start', { cause: error }), { why: whyNot(error) });
  }
  const book = practice;
  document.addEventListener('visibilitychange', look);
  window.addEventListener('storage', heard);

  /** `q`: a person said yes to it. A trick cuts without one. */
  async function cut(q?: Question) {
    if (q && stands(q, now.get()) !== 'yes') return;
    const id = q && yes(now, q);
    const is = (said: 'proven' | 'refused') => !id || tell(now, id, { said });
    now.set({ cut: 'asked' });
    try {
      const back = book.cut();
      // The copy in this browser says that it stopped before it gives back anything.
      if (now.get().page?.power !== 'on') is('proven');
      await back;
      if (is('proven')) now.set({ cut: 'ready' });
    } catch (error) { if (is('refused')) now.set({ cut: 'failed' }); throw error; }
  }
  async function choose(which: 'found' | 'last', question: string) {
    // What the phone wrote down and the book never took is looked for too: a person can have typed it by hand.
    await book.choose(which, question, session.waiting().map(({ id, send }) => ({ id, values: send })));
    // "It is not there" was said about the book before. Of the files that were found a person has to look again.
    if (which !== 'found') return;
    for (const { id, noted } of session.mine()) if (noted === 'missing') session.mark(id, { noted: undefined });
    now.set({ mine: session.mine() });
  }
  /** True when the book has it, or said no to it. `looked`: the person looked at the old screen, says that the entry is not there, and wants it typed again. */
  async function send(entry: Mine, looked = false): Promise<boolean> {
    // The example of the page goes in by itself. A trick is only for what the visitor sends.
    if (!entry.sample) tricks.sends(entry.id);
    // Before the copy has it, because the page can go away at any moment.
    count();
    try {
      const { problem } = await book.save(entry.send, entry.id, looked);
      // The page checks the same rules before. This is the second wall, and it says no without typing.
      if (problem) now.set({ failed: new Map(now.get().failed).set(entry.id, problem.code) });
      session.sent(entry.id);
      session.mark(entry.id, { taken: true, shopId: book.shopId, ...(looked && { noted: undefined }) });
      now.set({ mine: session.mine(), practice: 'open' });
      return true;
    } catch (error) {
      const why = whyNot(error);
      // The page has left this book. The entry is written down and goes into the next one.
      if (why === 'open_elsewhere') return false;
      if (why !== 'full' && why !== 'closed') throw error;
      now.set({ practice: why });
      return false;
    }
  }

  /** Nobody could tell what became of it. The copy knows by its number whether it has it. */
  async function ask(id: string) {
    const entry = session.mine().find((m) => m.id === id);
    if (!entry) return;
    if (!(await send(entry))) return;
    const failed = new Map(now.get().failed);
    if (failed.get(id) === UNKNOWN && failed.delete(id)) now.set({ failed });
  }

  // A question can be there from the start.
  onTheList(book);
  now.set({ practice: 'open', shop: true, shopId: book.shopId, ...known(book, now) });
  count();
  // Written while it was still starting, or when the page was closed too early. They get into the line in this order, before anything that comes later.
  // Nobody waits for them here: while the first one is typed, the page needs this line for the plug and for going away.
  for (const entry of session.waiting()) {
    send(entry).catch((error: unknown) => {
      onError(error);
      now.set({ failed: new Map(now.get().failed).set(entry.id, UNKNOWN) });
    });
  }
  return {
    send: async (entry) => { await send(entry, entry.noted === 'missing'); }, ask, look: () => { count(); return book.look(); }, close() { stopLooking(); book.close(); }, files: book.files,
    cut, hold: book.hold, tricks: tricks.face, choose,
    takeKeyboard: cannot, find: cannot, previewUndo: cannot, undo: cannot, restore: cannot, lookAgain: async () => book.look(),
    giveKeyboard: () => undefined, press: () => undefined, again: () => undefined, read: async () => true,
  };
}
