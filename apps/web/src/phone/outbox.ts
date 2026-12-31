import { CloudJob, JobInSnapshot } from '@1994/contract';

interface Options {
  shopId: string;
  send: (job: CloudJob) => Promise<JobInSnapshot>;
  online?: boolean;
  later?: (ms: number, run: () => void) => () => void;
  onChange?: (count: number, answer?: JobInSnapshot) => void;
  onError?: (error: unknown) => void;
}

function open(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('line', { autoIncrement: true });
      request.result.createObjectStore('ids');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// Wait for commit, not just a successful request. Storage can still fill up.
function transaction<T>(db: IDBDatabase, mode: IDBTransactionMode,
  start: (line: IDBObjectStore, ids: IDBObjectStore, done: (result: T) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['line', 'ids'], mode);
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

export async function openOutbox(options: Options) {
  const name = '1994:outbox:' + options.shopId;
  const db = await open(name);
  let online = options.online ?? navigator.onLine;
  let closed = false;
  let failures = 0;
  let cancel: (() => void) | undefined;
  let running: Promise<void> | undefined;
  let writes = Promise.resolve();
  let more = false;

  function count() {
    return transaction<number>(db, 'readonly', (line, _, done) => {
      const request = line.count();
      request.onsuccess = () => done(request.result);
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
      const job = CloudJob.parse(first.value);
      if (job.shopId !== options.shopId) throw Error('Wrong shop');
      let answer: JobInSnapshot;
      try {
        answer = JobInSnapshot.parse(await options.send(job));
        if (answer.id !== job.id || answer.kind !== job.kind) throw Error('Wrong job answer');
      } catch (error) {
        if (online && !closed) {
          const delay = Math.min(60000, 1000 * 2 ** failures++);
          cancel = (options.later ?? later)(delay, () => {
            cancel = undefined;
            return drain().catch(report);
          });
        }
        options.onError?.(error);
        return;
      }
      if (closed) return;
      await transaction<undefined>(db, 'readwrite', (line, _, done) => {
        line.delete(first.key);
        done(undefined);
      });
      failures = 0;
      if (!closed && options.onChange) options.onChange(await count(), answer);
    }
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

  window.addEventListener('online', connected);
  window.addEventListener('offline', disconnected);
  void drain().catch(report);
  return { enqueue, count, setOnline, close };
}
