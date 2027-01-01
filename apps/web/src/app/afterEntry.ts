// What a person can do with an entry or a record that is there already. It comes right after the first screen, together with the buttons for it.
import type { Field, Form, RecordRow, UndoPreview, Vals } from '@1994/contract';
import type { jobNumbers } from '../phone/jobs';
import type { Mine, Session } from '../session';
import { draftOf, originOf, wordsOf } from './again';
import { isEmpty, type Draft } from './entry';
import type { NoPreview } from './preview';
import { jobOf, practising, type Line, type Now, type NowStore } from './now';
import { openAgain } from './reread';
import { mayBeIn } from './twice';

/** What the phone lends for it. */
export interface Lent {
  store: NowStore; now: Now; session: Session; form: Form; fields: readonly Field[];
  draft: Draft; entry?: Mine; ended: boolean; key?: string; twice?: string;
  numbers: ReturnType<typeof jobNumbers>;
  /** The version of the book at the last search. */
  foundAt: { current?: number };
  here: () => string | undefined;
  run: <T>(work: (l: Line) => Promise<T>) => Promise<T | undefined>;
  /** The person takes other words into the form. */
  fresh: (values: Draft) => void;
  post: (written: Mine, rest?: string[]) => void;
  throwAway: (id: string) => Promise<void>;
  setTwice: (id?: string) => void;
  setShown: (id: string) => void;
  setTrouble: (what: 'phoneFull' | NoPreview['says']) => void;
  written: (change: (was: Draft) => Draft, all?: boolean) => void;
  noExample: () => void;
  another: () => void;
  practise: (newBook?: boolean) => void;
  /** The keyboard goes to what comes next. */
  goOn: () => void;
}

export function afterEntry({ store, now, session, form, fields, draft, entry, ended, key, twice, numbers, foundAt, here, run, fresh, post, throwAway, setTwice, setShown, setTrouble, written, noExample, another, practise, goOn }: Lent) {
  /** The record that the shop has under this number, with the words of the person when it is still the same one by name. */
  const anew = (was: Draft, found: RecordRow | undefined, shopId: string, at = 0) => {
    if (!found) throw Error('The record is gone');
    fresh({ ...openAgain(was, found, shopId, at, fields[0]!.key), kin: was.kin, heirs: was.heirs });
  };
  return {
    /** An entry that no shop has is a form again, so its words are not lost. The person looks and taps Save. */
    intoPractice(newBook?: boolean) {
      if (entry && !entry.sample && !['saved', 'undone'].includes(jobOf(now, entry.id)?.state ?? '')) fresh({ ...originOf(entry), ...(ended ? { values: wordsOf(entry), orders: entry.orders, unsure: [], from: entry.id } : draftOf(entry)) });
      // Somebody who has nothing open and wrote nothing still gets the example.
      else if (entry || !isEmpty(draft)) another(); else goOn();
      practise(newBook);
    },
    /** Reads the record under this number once more, whoever it is, and the person goes on with that. */
    openAgain: () => void run(async (l) => { const { shopId, page } = store.get(); const { row } = draft; if (row && shopId && shopId === draft.shopId) anew(draft, (await l.find(form.id, row.key)).find((r) => r.key === row.key), shopId, page?.headRev); }),
    /** Its shop has ended: the same words as a new entry, for the shop that is here now or comes next. The person looks and taps Save. */
    intoNewShop() {
      if (!entry) return;
      if (now.link === 'ended') void run(async (l) => l.again());
      // The next shop is not known yet, or it is this one.
      fresh({ ...originOf(entry), values: wordsOf(entry), orders: entry.orders, unsure: [], shopId: now.link === 'ended' ? undefined : here(), from: entry.id });
    },
    /** No shop has it, and nothing will type it in any more. So the person may throw it away, and only the person. */
    throwAway: entry && !entry.sample && !practising(now) && (key === 'dropped' || (ended && key === 'unknown')) ? () => throwAway(entry.id) : undefined,
    changeIt: () => entry && fresh({ shopId: here(), ...originOf(entry), ...draftOf(entry) }),
    /** Nobody could tell, or the shop gave up. It can be there all the same, so the shop is asked about the old number before anything else. */
    tryAgain() {
      if (!entry) return;
      // The practice book itself knows what it has under this number, so there the same one is tried again.
      void run(async (l) => { if (practising(now)) await l.send(entry); else if (await l.read(entry.id)) setTwice(entry.id); else await l.ask(entry.id); });
    },
    /** The person read that there can be two of it then, and wants it. Only here the same words get a new number. */
    sendTwice() {
      if (!entry || twice !== entry.id) return;
      setTwice(undefined);
      const origin = originOf(entry);
      post({ ...entry, ...origin, id: numbers.start('add_another'), of: undefined, taken: undefined, proven: undefined, tried: undefined, refused: undefined, noted: undefined, sample: undefined }, mayBeIn(store.get(), session, origin));
    },
    /** Asks what became of it. The number stays, so it can never go in twice. */
    askAgain: () => entry && void run((l) => l.ask(entry.id)),
    keepMine: () => entry && void run((l) => l.keepMine(entry).catch((error: { row?: RecordRow }) => {
      // Somebody else has this number now. So the person sees the record first.
      if (!error.row || !entry.shopId || entry.shopId !== store.get().shopId) throw error;
      anew(draftOf(entry), error.row, entry.shopId, store.get().page?.headRev);
    })).then((next) => { if (next) setShown(next); }),
    note(noted: 'there' | 'missing') {
      if (!entry) return;
      setTwice(undefined);
      if (!session.remember({ ...entry, noted })) return setTrouble('phoneFull');
      store.set({ mine: session.list(store.get().shopId) });
      void run(async (l) => l.look());
    },
    /** Puts what a pasted message says into the boxes. */
    fill(values: Vals, unsure: string[]) {
      written((was) => ({ ...was, values: { ...was.values, ...values }, unsure }), true);
      noExample();
    },
    /** The records that were found, with the shop they are in. */
    async find(query: string) {
      const { shopId, page } = store.get();
      foundAt.current = page?.headRev;
      const rows = await run((l) => l.find(form.id, query));
      return rows && shopId && { shopId, rows };
    },
    /** A record is only opened in its own shop. */
    open(row: RecordRow, shopId: string) { if (store.get().shopId === shopId) fresh({ values: { ...row.values }, row, shopId, at: foundAt.current, unsure: [] }); },
    /** Nothing, when there is none. Then the page has said why, or the person did not want to wait. */
    previewUndo: (jobId: string, signal?: AbortSignal) => run((l) => l.previewUndo(jobId, signal).catch((error): undefined => { if (!signal?.aborted) throw error; })),
    undo: (preview: UndoPreview) => run((l) => l.undo(preview)),
  };
}
