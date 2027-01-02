// Where the practice copy keeps its book: this browser's own database, and nowhere else.
import type { JobInSnapshot, PracticeJob } from '@1994/contract';
import type { BookRow } from './checker';
import type { Files } from './pc.worker';

export interface Head { rev: number; sha: string; files: Files }
/** `number` is the customer number that it was typed under last. `doubt`: a person took a book that it can be in, and it has no receipt.
 *  `row`: its record as it was saved. Whether it still stands there is asked of the book each time. */
export interface Entry { n: number; job: PracticeJob; view: JobInSnapshot; tries: number; number?: string; doubt?: boolean; row?: BookRow }
/** The old computer held something that our entry does not explain, or nobody could look. Nothing is typed until a person decides.
 *  `from` is the book that the computer was given, and `files` the disk exactly as it was found. Without files nobody could read it. */
export interface Question { id: string; n: number; entry?: string; from: string; files?: Files }
export interface Shop { shopId: string; deviceId: string }

/** full = the browser has no room. closed = it lets us keep nothing. moved = another page changed the book. gone = another page threw it
 *  away, and there may be a new one, or a person took it over there. lost = the browser closed the database for good, as it does when somebody deletes the data of this site.
 *  open_elsewhere = another tab has it open. */
export class KeepError extends Error {
  constructor(readonly why: 'full' | 'closed' | 'moved' | 'gone' | 'lost' | 'open_elsewhere') { super(`the browser did not keep it: ${why}`); }
}
const wrong = (error: DOMException | Error | null) => (error instanceof KeepError ? error : new KeepError(error?.name === 'QuotaExceededError' ? 'full' : 'closed'));

/** One tab at a time, because two would type into the same book, or throw away one that is in use. Gives back the way to let go, and `still`.
 *  A browser without locks cannot promise that, so the practice copy does not start there.
 *  `take`: the person wants it here, also when another tab holds it and sleeps. That tab may hear of it only when it wakes, and until then it believes that it
 *  has the book. So the lock alone is no promise: `shop` in openKeep. `onTaken`: another tab did the same to this one.
 *  `still` refuses when that has happened. Asked after the number of the book is read: a tab that takes it later gives the book the next number. */
export async function onlyHere(take = false, onTaken: () => void = () => undefined): Promise<{ letGo: () => void; still: () => Promise<void> }> {
  if (!('locks' in navigator)) throw new Error('This browser cannot hold a second tab back.');
  return new Promise((done, fail) => {
    let [has, taken] = [false, false];
    // The browser tells of a lock that was taken before it answers a later question about locks.
    const still = async () => { await navigator.locks.query(); if (taken) throw new KeepError('open_elsewhere'); };
    // This tab may have let go of it just now, so it waits a moment.
    navigator.locks.request('1994:practice', take ? { steal: true } : { signal: AbortSignal.timeout(500) }, () => new Promise<void>((letGo) => { has = true; done({ letGo, still }); }))
      .catch(() => { if (has) { taken = true; onTaken(); } else fail(new KeepError('open_elsewhere')); });
  });
}

export type Keep = Awaited<ReturnType<typeof openKeep>>;
export async function openKeep(name = '1994:practice') {
  const db = await new Promise<IDBDatabase>((done, fail) => {
    const ask = indexedDB.open(name, 1);
    ask.onupgradeneeded = () => {
      ask.result.createObjectStore('shop');
      ask.result.createObjectStore('book');
      ask.result.createObjectStore('line', { keyPath: 'view.id' });
    };
    ask.onerror = () => fail(wrong(ask.error));
    ask.onblocked = () => fail(new KeepError('closed'));
    ask.onsuccess = () => done(ask.result);
  });
  let onLost: () => void = () => undefined;
  db.onversionchange = () => { db.close(); onLost(); };
  db.onclose = () => { onLost(); };

  /** Done means the browser has finished the whole transaction, not only taken the question. */
  const within = <T = undefined>(mode: IDBTransactionMode, work: (store: (name: 'shop' | 'book' | 'line') => IDBObjectStore, give: (result: T) => void, stop: (error: Error) => void) => void) =>
    new Promise<T>((done, fail) => {
      let tx: IDBTransaction;
      let result: T;
      let stopped: Error | undefined;
      try {
        tx = db.transaction(['shop', 'book', 'line'], mode, { durability: 'strict' });
      } catch (error) {
        // Of a closed database, or of one without its parts, nothing can be read again.
        const { name: why } = error as DOMException;
        return fail(why === 'InvalidStateError' || why === 'NotFoundError' ? new KeepError('lost') : wrong(error as DOMException));
      }
      tx.oncomplete = () => done(result);
      tx.onabort = () => fail(wrong(stopped ?? tx.error));
      const stop = (error: Error) => { stopped ??= error; try { tx.abort(); } catch { /* it has ended by itself */ } };
      try { work((s) => tx.objectStore(s), (r) => { result = r; }, stop); } catch (error) { stop(error as Error); }
    });

  /** The number of the book that this page opened. A new book has another one. */
  let own: string | undefined;
  /** How often a person took the book over from another tab. A tab that slept through that still has the number from before, so it can do nothing here any more. */
  let turn = 0;
  /** The same, but only while the book is still the one that this page opened, and nobody took it over. Asked in the same transaction, so nothing gets between. */
  const inBook = <T = undefined>(mode: IDBTransactionMode, work: Parameters<typeof within<T>>[1]) => within<T>(mode, (store, give, stop) => {
    const ask = store('shop').get('own') as IDBRequest<Shop | undefined>;
    const taken = store('shop').get('turn') as IDBRequest<number | undefined>;
    taken.onsuccess = () => {
      if (ask.result?.shopId !== own || (taken.result ?? 0) !== turn) return stop(new KeepError('gone'));
      try { work(store, give, stop); } catch (error) { stop(error as Error); }
    };
  });

  /** Is the kept book this one? Before the first one is written there is only the starting book. */
  const isOn = (now: Head | undefined, good: Pick<Head, 'rev' | 'sha'>) => (now ? now.rev === good.rev && now.sha === good.sha : good.rev === 0);
  const QUESTIONS = IDBKeyRange.bound('question ', 'question ~');
  const keyOf = (id: string) => `question ${id}`;

  return {
    /** `take`: from here on every other page that has it open can neither read nor write it. */
    shop: async (fresh: Shop, take = false) => {
      const found = await within<{ shop: Shop; turn: number }>('readwrite', (store, give) => {
        const ask = store('shop').get('own') as IDBRequest<Shop | undefined>;
        const taken = store('shop').get('turn') as IDBRequest<number | undefined>;
        taken.onsuccess = () => {
          if (!ask.result) store('shop').put(fresh, 'own');
          const now = (taken.result ?? 0) + (take ? 1 : 0);
          if (take) store('shop').put(now, 'turn');
          give({ shop: ask.result ?? fresh, turn: now });
        };
      });
      own = found.shop.shopId;
      turn = found.turn;
      return found.shop;
    },
    /** The browser closes the database under this page. Not when the page closes it. */
    lost: (hears: () => void) => { onLost = hears; },
    /** Fails when the book is gone. */
    here: () => inBook('readonly', () => undefined),
    load: () => inBook<{ head?: Head; line: Entry[]; questions: Question[] }>('readonly', (store, give) => {
      const head = store('book').get('head') as IDBRequest<Head | undefined>;
      const questions = store('book').getAll(QUESTIONS) as IDBRequest<Question[]>;
      const line = store('line').getAll() as IDBRequest<Entry[]>;
      line.onsuccess = () => give({ head: head.result, line: line.result.sort((a, b) => a.n - b.n), questions: questions.result.sort((a, b) => a.n - b.n) });
    }),
    /** Another page can have the same entry. What it saved stays, an older state is never put over a newer one, and nothing while a question about it is open. */
    put: (entry: Entry) => inBook('readwrite', (store, _give, stop) => {
      const asks = store('book').getAll(QUESTIONS) as IDBRequest<Question[]>;
      const now = store('line').get(entry.view.id) as IDBRequest<Entry | undefined>;
      now.onsuccess = () => {
        const kept = now.result?.view;
        if (asks.result.some((q) => q.entry === entry.view.id)) return stop(new KeepError('moved'));
        if (kept && (kept.state === 'saved' || kept.stateVersion > entry.view.stateVersion)) return stop(new KeepError('moved'));
        store('line').put(entry);
      };
    }),
    /** The question, the last good book and the entry that was typed then, in one step. Only on top of the book that is the good one now, and only
     *  while the entry is as this page wrote it down last (`was`). */
    ask: (question: Question, good: Head, entry?: Entry, was?: number) => inBook('readwrite', (store, _give, stop) => {
      const now = store('book').get('head') as IDBRequest<Head | undefined>;
      const old = entry && store('line').get(entry.view.id) as IDBRequest<Entry | undefined>;
      (old ?? now).onsuccess = () => {
        const kept = old?.result?.view;
        if (!isOn(now.result, good) || (kept && (kept.state === 'saved' || kept.stateVersion !== (was ?? kept.stateVersion)))) return stop(new KeepError('moved'));
        store('book').put(question, keyOf(question.id));
        if (!now.result) store('book').put(good, 'head');
        if (entry) store('line').put(entry);
      };
    }),
    /** The answer of a person in one step: the question goes, the book that was found takes the place of the good one or not, and the entries go on.
     *  `known` = false: the question was never written down, because there was no room for it. */
    choose: (question: Question, good: Head, found?: Head, entries: Entry[] = [], known = true) => inBook('readwrite', (store, _give, stop) => {
      const asked = store('book').get(keyOf(question.id)) as IDBRequest<Question | undefined>;
      const now = store('book').get('head') as IDBRequest<Head | undefined>;
      now.onsuccess = () => {
        if ((known && !asked.result) || !isOn(now.result, good)) return stop(new KeepError('moved'));
        store('book').delete(keyOf(question.id));
        if (found) store('book').put(found, 'head');
        for (const entry of entries) {
          const old = store('line').get(entry.view.id) as IDBRequest<Entry | undefined>;
          old.onsuccess = () => { if (old.result?.view.state !== 'saved') store('line').put(entry); };
        }
      };
    }),
    /** The new book and its receipt together, or neither. Only on top of the book that was typed into, and never while a question is open. */
    save: (head: Head, entry: Entry, parent: { rev: number; sha: string }) => inBook('readwrite', (store, _give, stop) => {
      const open = store('book').count(QUESTIONS);
      const now = store('book').get('head') as IDBRequest<Head | undefined>;
      now.onsuccess = () => {
        if (open.result) return stop(new KeepError('moved'));
        if (!isOn(now.result, parent)) return stop(new KeepError('moved'));
        const old = store('line').get(entry.view.id) as IDBRequest<Entry | undefined>;
        old.onsuccess = () => {
          if (old.result?.view.state === 'saved') return stop(new KeepError('moved'));
          store('book').put(head, 'head');
          store('line').put(entry);
        };
      };
    }),
    clear: () => (own === undefined ? within : inBook)('readwrite', (store) => { for (const s of ['shop', 'book', 'line'] as const) store(s).clear(); }),
    close: () => db.close(),
  };
}
