// What a person can do with an entry or a record that is there already. It comes right after the first screen, together with the buttons for it.
import type { Form, RecordRow, UndoPreview, Vals } from '@1994/contract';
import type { Question } from '../desk/history/asked';
import type { jobNumbers } from '../phone/jobs';
import type { Mine, Session } from '../session';
import { draftOf, originOf } from './again';
import { isEmpty, type Draft } from './entry';
import { NEW } from './job';
import type { Refused } from './preview';
import { jobOf, practising, type Line, type Now, type NowStore } from './now';
import { mayBeIn } from './twice';

/** The list of the practice copy, which is not open. Made once, because the page looks at it each time it is drawn. */
const copies = new WeakMap<Session, Session>();
function copyOf(session: Session) {
  const copy = copies.get(session) ?? session.practice();
  copies.set(session, copy);
  return copy;
}

/** What a search found, with the shop it is in, the version that its book had before, and when the values of the shop went last. */
export interface Found { shopId: string; gone: number; rows: readonly RecordRow[]; at?: number }

/** What the phone lends for it. */
export interface Lent {
  store: NowStore; now: Now; session: Session; form: Form;
  draft: Draft; entry?: Mine; ended: boolean; key?: string; twice?: string;
  numbers: ReturnType<typeof jobNumbers>;
  /** The version of the book at the last search. */
  here: () => string | undefined;
  run: <T>(work: (l: Line) => Promise<T>) => Promise<T | undefined>;
  /** The person takes other words into the form. */
  fresh: (values: Draft) => void;
  post: (written: Mine, rest?: string[]) => void;
  throwAway: (id: string) => Promise<void>;
  setTwice: (id?: string) => void;
  setTrouble: (what: 'phoneFull' | Refused['says']) => void;
  written: (change: (was: Draft) => Draft, all?: boolean) => void;
  noExample: () => void;
  another: () => void;
  practise: (newBook?: boolean) => void;
  /** Opens the answer of another entry. */
  setShown: (id?: string) => void;
  /** The keyboard goes to what comes next. */
  goOn: () => void;
}

export function afterEntry({ store, now, session, form, draft, entry, ended, key, twice, numbers, here, run, fresh, post, throwAway, setTwice, setTrouble, written, noExample, another, practise, setShown, goOn }: Lent) {
  /** The number stays, so it can never go in twice. An undo whose preview is over goes away, and the entry that it was for stands there again. */
  const ask = async (l: Line, yes = false) => { await l.ask(entry!.id, yes); if (entry!.kind === 'undo' && !session.mine().some((e) => e.id === entry!.id)) setShown(entry!.of); };
  /** The answer of a moment ago can have said it, so it is read where that is written down. An undo takes nothing back twice: its preview is over then. */
  const forgotten = () => entry?.kind !== 'undo' && !!session.mine().find((e) => e.id === entry?.id)?.gone;
  return {
    /** So many entries wait in the practice copy, and nothing of it runs. Only its own tap starts it. */
    practiceWaits: practising(now) ? 0 : Number(copyOf(session).setting('waits')) || 0,
    /** An entry that no shop has is a form again, so its words are not lost. The person looks and taps Save. */
    intoPractice(newBook?: boolean) {
      if (entry && !entry.sample && !['saved', 'undone'].includes(jobOf(now, entry.id)?.state ?? '')) fresh({ ...originOf(entry), ...(ended ? { values: entry.values, orders: entry.orders, unsure: [], from: entry.id } : draftOf(entry)) });
      // Somebody who has nothing open and wrote nothing still gets the example.
      else if (entry || !isEmpty(draft)) another(); else goOn();
      practise(newBook);
    },
    /** Its shop has ended: the same words as a new entry, for the shop that is here now or comes next. The person looks and taps Save. */
    intoNewShop() {
      if (!entry) return;
      if (now.link === 'ended') void run(async (l) => l.again());
      // The next shop is not known yet, or it is this one.
      fresh({ ...originOf(entry), values: entry.values, orders: entry.orders, unsure: [], shopId: now.link === 'ended' ? undefined : here(), from: entry.id });
    },
    /** Nothing will type it in any more, and it is not surely saved or undone. So the person may throw it away, and only the person. */
    throwAway: entry && !entry.sample && !practising(now) && (key === 'dropped' || (ended && !/^(saved|undone)/.test(key ?? 'saved'))) ? () => throwAway(entry.id) : undefined,
    changeIt: () => entry && fresh({ shopId: here(), ...originOf(entry), ...draftOf(entry) }),
    /**
     * Nobody could tell, or the shop gave up. It can be there all the same, so the shop is asked about the old number before anything else. What the shop had
     * and forgot can be in the file already, so the person reads that first.
     */
    tryAgain() {
      if (!entry) return;
      // The practice book itself knows what it has under this number, so there the same one is tried again.
      void run(async (l) => { if (practising(now)) await l.send(entry); else if (await l.read(entry.id) || forgotten()) setTwice(entry.id); else await ask(l); });
    },
    /** The person read that there can be two of it then, and wants it. Only here the same words get a new number, but for a shop that forgot the old one that one is as good as new. */
    sendTwice() {
      if (!entry || twice !== entry.id) return;
      setTwice(undefined);
      if (forgotten()) return void run((l) => ask(l, true));
      const origin = originOf(entry);
      post({ ...entry, ...origin, ...NEW, id: numbers.another(), of: undefined }, mayBeIn(store.get(), session, origin));
    },
    /** Asks what became of it. */
    askAgain: () => entry && void run((l) => ask(l)),
    /** The shop did not answer, and the person does not want to wait for the next question. */
    askNow: () => entry && void run((l) => l.read(entry.id).catch(() => undefined)),
    note(noted: 'there' | 'missing') {
      if (!entry) return;
      setTwice(undefined);
      if (!session.remember({ ...entry, noted })) return setTrouble('phoneFull');
      store.set({ mine: session.mine() });
      void run(async (l) => l.look());
    },
    /** Puts what a pasted message says into the boxes. `keeps`: the example stays on the phone, because what asked for this stands in its answer. */
    fill(values: Vals, unsure: string[], keeps = false) {
      written((was) => ({ ...was, values: { ...was.values, ...values }, unsure }), true);
      if (!keeps) noExample();
    },
    async find(query: string): Promise<Found | undefined> {
      const { shopId, page, gone } = store.get();
      const rows = await run((l) => l.find(form.id, query));
      return rows && shopId ? { shopId, gone, rows, at: page?.headRev } : undefined;
    },
    /** A record is only opened in its own shop, and only until the values of the shop go. */
    open(row: RecordRow, { shopId, gone, at }: Found) { if (store.get().shopId === shopId && store.get().gone === gone) fresh({ values: { ...row.values }, row, shopId, at, unsure: [] }); },
    /** Nothing, when there is none. Then the page has said why, or the person did not want to wait. */
    previewUndo: (jobId: string, signal?: AbortSignal, shopId?: string) => run((l) => l.previewUndo(jobId, signal, shopId).catch((error): undefined => { if (!signal?.aborted) throw error; })),
    undo: (preview: UndoPreview, q?: Question) => run((l) => l.undo(preview, q)),
  };
}
