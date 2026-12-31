import { CloudJob, type JobInSnapshot } from '@1994/contract';
import { outboxOf, UNKNOWN } from '../session';
import { deliverOne, inLine, type Delivery, type FailedJob } from './delivery';

interface Options extends Delivery {
  online?: boolean;
  /** Asked right before each send. False: this browser is no longer in that shop, or cannot write down that the entry goes. Then nothing goes. */
  mayGo?: (jobId: string) => boolean;
  later?: (ms: number, run: () => void) => () => void;
  onChange?: (count: number, answer?: JobInSnapshot) => void;
  onError?: (error: unknown) => void;
}

function open(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 2);
    request.onupgradeneeded = event => {
      if (event.oldVersion === 0) {
        request.result.createObjectStore('line', { autoIncrement: true });
        request.result.createObjectStore('ids');
      }
      request.result.createObjectStore('failed');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// Wait for commit, not just a successful request. Storage can still fill up.
function transaction<T>(db: IDBDatabase, mode: IDBTransactionMode,
  start: (line: IDBObjectStore, ids: IDBObjectStore, done: (result: T) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['line', 'ids', 'failed'], mode);
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error ?? Error('Outbox transaction aborted'));
    start(tx.objectStore('line'), tx.objectStore('ids'), value => { result = value; });
  });
}

async function remember(db: IDBDatabase, job: CloudJob) {
  // Retain a digest after delivery so repeated taps cannot replace the body.
  const json = JSON.stringify(job, (_key, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]]));
  });
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  const digest = btoa(String.fromCharCode(...new Uint8Array(hash)));
  const same = await transaction<boolean>(db, 'readwrite', (line, ids, done) => {
    const known = ids.get(job.id);
    known.onsuccess = () => {
      if (known.result !== undefined) return done(known.result === digest);
      ids.add(digest, job.id);
      line.add(job);
      done(true);
    };
  });
  if (!same) throw Error('Job number reused with a different body');
}

function later(ms: number, run: () => void) {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
}

const localLocks = new Map<string, Promise<void>>();

function exclusive(name: string, deliver: () => Promise<void>) {
  if (navigator.locks) return navigator.locks.request(name, deliver);
  const previous = localLocks.get(name) ?? Promise.resolve();
  const work = previous.then(deliver, deliver).finally(() => {
    if (localLocks.get(name) === work) localLocks.delete(name);
  });
  localLocks.set(name, work);
  return work;
}

/** Takes entries out of the line to a shop for good, whatever became of them. An entry without a number is given as undefined. */
export async function eraseRows(shopId: string, gone: (id: string | undefined) => boolean) {
  const db = await open(outboxOf(shopId));
  try {
    await transaction(db, 'readwrite', (line, ids) => {
      const each = (store: IDBObjectStore, idOf: (row: IDBCursorWithValue) => unknown) => {
        const rows = store.openCursor();
        rows.onsuccess = () => {
          const row = rows.result;
          if (!row) return;
          const id = idOf(row);
          if (gone(typeof id === 'string' ? id : undefined)) row.delete();
          row.continue();
        };
      };
      each(line, ({ value }) => (inLine(value).body as CloudJob | null)?.id);
      each(line.transaction.objectStore('failed'), ({ value }) => ((value as FailedJob).job as CloudJob | null)?.id);
      each(ids, ({ key }) => key);
    });
  } finally { db.close(); }
}

export async function openOutbox(options: Options) {
  const name = outboxOf(options.shopId);
  const db = await open(name);
  let online = options.online ?? navigator.onLine;
  let closed = false;
  let failures = 0;
  let cancel: (() => void) | undefined;
  let running: Promise<void> | undefined;
  let writes = Promise.resolve();
  let more = false;

  function count() {
    if (closed) return Promise.resolve(0);
    return transaction<number>(db, 'readonly', (line, _, done) => {
      const request = line.count();
      request.onsuccess = () => done(request.result);
    });
  }

  function failed() {
    if (closed) return Promise.resolve([]);
    return transaction<FailedJob[]>(db, 'readonly', (line, _, done) => {
      const request = line.transaction.objectStore('failed').getAll();
      request.onsuccess = () => done(request.result);
    });
  }

  /**
   * Puts what nobody could tell back into the line. It is asked about first, and sent again only when the shop has no such number.
   * With a body it is about that one entry: it is asked about also when this line lost it, and it does not wait for its turn.
   * After a clear no only a person can ask again.
   */
  async function askAgain(body?: CloudJob, person = false) {
    if (closed || (body && body.shopId !== options.shopId)) return;
    const id = body?.id;
    const moved = await transaction<boolean>(db, 'readwrite', (line, _, done) => {
      const rows = line.transaction.objectStore('failed').openCursor();
      let any = false;
      rows.onsuccess = () => {
        const row = rows.result;
        if (!row) {
          if (!body || any) return done(any);
          const all = line.getAll();
          all.onsuccess = () => {
            const here = (all.result as unknown[]).some((entry) => (inLine(entry).body as CloudJob | null)?.id === id);
            if (!here) line.add({ pendingRead: body });
            done(!here);
          };
          return;
        }
        const { job, reason } = row.value as FailedJob;
        if (id ? (job as CloudJob | null)?.id === id : reason === UNKNOWN) {
          any = true;
          if (reason === UNKNOWN || person) {
            line.put({ pendingRead: job }, row.key);
            row.delete();
          }
        }
        row.continue();
      };
    });
    if (moved && !closed) options.onChange?.(await count());
    if (id) { cancel?.(); cancel = undefined; }
    await drain();
  }

  /** Written down before it goes: a page that dies now must know later that the shop may have it. False: the row is gone. */
  function going(key: IDBValidKey, body: unknown) {
    return transaction<boolean>(db, 'readwrite', (line, _, done) => {
      const row = line.getKey(key);
      row.onsuccess = () => { if (row.result !== undefined) line.put({ tried: body }, key); done(row.result !== undefined); };
    });
  }

  async function deliver() {
    while (online && !closed && !cancel) {
      more = false;
      const first = await transaction<IDBCursorWithValue | null>(db, 'readonly', (line, _, done) => {
        const request = line.openCursor();
        request.onsuccess = () => done(request.result);
      });
      if (!first || !online || closed) return;
      const { body, went } = inLine(first.value);
      const job = CloudJob.safeParse(body).data;
      if (job && options.mayGo && !options.mayGo(job.id)) return waitAndDrain();
      if (job && !went && !(await going(first.key, body))) continue;
      if (closed) return;
      const result = await deliverOne(first.value, options);
      if (closed) return;
      if ('retry' in result) {
        waitAndDrain();
        options.onError?.(result.retry);
        return;
      }
      // The send took time. If the row is gone by now, a person deleted it or the shop ended: nothing of it may come back.
      const kept = await transaction<boolean>(db, 'readwrite', (line, _, done) => {
        const row = line.getKey(first.key);
        row.onsuccess = () => {
          if (row.result === undefined) return done(false);
          // Remember the check across reloads. Never resend just because a read failed.
          if ('again' in result || 'pendingRead' in result) line.put(result, first.key);
          else {
            if ('failed' in result) line.transaction.objectStore('failed').add(result.failed, first.key);
            line.delete(first.key);
          }
          done(true);
        };
      });
      // After a broken line the wait is already over. After an answer that says nothing the shop gets some time.
      if (kept && 'again' in result) { if (went === 'silent') continue; return waitAndDrain(); }
      if (kept && 'pendingRead' in result) continue;
      failures = 0;
      if (closed) return;
      if (kept && 'failed' in result) options.onError?.(Error(result.failed.reason));
      options.onChange?.(await count(), kept && 'answer' in result ? result.answer : undefined);
    }
  }

  function waitAndDrain() {
    if (!online) return;
    const delay = Math.min(60000, 1000 * 2 ** failures++);
    cancel = (options.later ?? later)(delay, () => {
      cancel = undefined;
      return drain().catch(report);
    });
  }

  function report(error: unknown) {
    if (options.onError) options.onError(error);
    else throw error;
  }

  // Web Locks serialize tabs. The database also deduplicates by id if a tab dies mid-send.
  function drain(): Promise<void> {
    if (!online || closed || cancel) return Promise.resolve();
    if (running) {
      more = true;
      return running;
    }
    const work = exclusive(name, deliver);
    running = work.finally(() => {
      running = undefined;
      if (more && online && !closed && !cancel) {
        more = false;
        return drain();
      }
    });
    return running;
  }

  async function enqueue(body: CloudJob) {
    const job = CloudJob.parse(body);
    if (closed || job.shopId !== options.shopId) throw Error('Outbox closed or wrong shop');
    // Hashing is async. Keep tap order even if a later digest finishes first.
    const write = writes.then(() => remember(db, job));
    writes = write.catch(() => undefined);
    await write;
    if (!closed && options.onChange) options.onChange(await count());
    await drain();
  }

  function setOnline(value: boolean) {
    online = value;
    cancel?.();
    cancel = undefined;
    return drain();
  }

  const connected = () => void setOnline(true).catch(report);
  const disconnected = () => void setOnline(false);
  function close() {
    closed = true;
    cancel?.();
    window.removeEventListener('online', connected);
    window.removeEventListener('offline', disconnected);
    db.close();
  }

  // Somebody deletes everything of this browser, here or in another tab. A line that stays open would hold it up.
  db.onversionchange = close;
  window.addEventListener('online', connected);
  window.addEventListener('offline', disconnected);
  void askAgain().catch(report);
  return { enqueue, askAgain, count, failed, setOnline, close };
}
