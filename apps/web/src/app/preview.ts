// The preview of an undo is made by a machine, so the first answer is often: not yet. The waiting for it is here and nowhere else.
import type { UndoPreview } from '@1994/contract';
import { UnclearAnswer } from '../phone/answer';

/** Seconds and minutes of the contract, under the table of rights. */
const ASK_AGAIN = 2000;
const RING_AGAIN = 10000;
const PATIENCE = 120000;
/** So long the shop keeps a preview. Whoever comes back later than that would only start a new one. */
const COUNTS = 600000;

/** No preview, and the words that say why. */
export class NoPreview extends Error {
  constructor(readonly says: 'undoSlow' | 'undoCannot') { super(says); }
}
/** Nobody waits for it any more. That is no fault, so nothing is said. */
const left = () => new DOMException('Nobody waits for this preview', 'AbortError');
const REFUSED = new Set(['only_an_add', 'not_saved', 'changed_later', 'cannot_rebuild']);

/** What an error of the shop means for somebody who waits. Nothing: it is only not there yet. */
function endOf(error: unknown): unknown {
  const { details, status } = (error ?? {}) as { details?: unknown; status?: unknown };
  if (REFUSED.has(details as string)) return new NoPreview('undoCannot');
  // The next question has the head of the book that the page knows by then.
  if (details === 'book_moved' || error instanceof UnclearAnswer || error instanceof TypeError) return undefined;
  return status === 0 || Number(status) >= 500 ? undefined : error;
}

interface Options {
  /** One question. Null: the machine is still at it. */
  ask: () => Promise<UndoPreview | null>;
  /** Wakes the machine. It may fail, because the next ring comes anyway. */
  ring: () => Promise<unknown>;
  clock: { now(): number; later(ms: number, run: () => Promise<void>): () => void };
  /** Its reason ends the waiting. */
  signal: AbortSignal;
}

/** Asks until the preview is there, and never two questions at once. While nobody looks at the page it is still. */
export function waitForPreview({ ask, ring, clock, signal }: Options): Promise<UndoPreview> {
  const began = clock.now();
  const hidden = () => document.visibilityState === 'hidden';
  return new Promise((done, fail) => {
    const timers: Record<string, () => void> = {};
    let over = false;
    let asking = false;
    let rang: number | undefined;
    /** How long somebody looked at it, up to the last time that the page went away. */
    let seen = 0;
    let since = began;

    const plan = (what: string, ms: number, run: () => void) => { timers[what]?.(); timers[what] = clock.later(Math.max(0, ms), async () => { if (!over) run(); }); };
    const still = () => { for (const cancel of Object.values(timers)) cancel(); };
    function end(tell: () => void) {
      over = true;
      still();
      document.removeEventListener('visibilitychange', look);
      signal.removeEventListener('abort', stop);
      tell();
    }
    const stop = () => end(() => fail(signal.reason));

    function bell() {
      // Nobody looks. The next look rings.
      if (hidden()) { rang = -Infinity; return; }
      rang = clock.now();
      void ring().catch(() => undefined);
      plan('ring', RING_AGAIN, bell);
    }
    async function question() {
      if (asking) return;
      asking = true;
      let answer: UndoPreview | null = null;
      let failed = false;
      try { answer = await ask(); } catch (error) {
        failed = true;
        const why = endOf(error);
        if (why && !over) end(() => fail(why));
      }
      asking = false;
      if (over) return;
      if (answer) return end(() => done(answer!));
      if (!failed && rang === undefined) bell();
      if (!hidden()) plan('ask', ASK_AGAIN, () => void question());
    }
    function look() {
      const now = clock.now();
      if (hidden()) { seen += now - since; return still(); }
      since = now;
      plan('stop', Math.min(PATIENCE - seen, began + COUNTS - now), () => end(() => fail(new NoPreview('undoSlow'))));
      if (now - began >= COUNTS) return;
      if (rang !== undefined) { if (rang + RING_AGAIN > now) plan('ring', rang + RING_AGAIN - now, bell); else bell(); }
      void question();
    }

    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop);
    document.addEventListener('visibilitychange', look);
    if (!hidden()) look();
  });
}

interface Waiting { preview: Promise<UndoPreview>; people: number; end: AbortController }

/** One waiting for each entry, however many places of the page ask for it. It goes on until the last of them says no. */
export function previews() {
  const all = new Map<string, Waiting>();
  return {
    of(jobId: string, start: (signal: AbortSignal) => Promise<UndoPreview>, signal?: AbortSignal): Promise<UndoPreview> {
      if (signal?.aborted) return Promise.reject(left());
      let one = all.get(jobId);
      if (!one) {
        const end = new AbortController();
        const mine: Waiting = { people: 0, end, preview: start(end.signal).finally(() => { if (all.get(jobId) === mine) all.delete(jobId); }) };
        all.set(jobId, one = mine);
      }
      const { preview, end } = one;
      one.people++;
      return new Promise((done, fail) => {
        const no = () => {
          fail(left());
          if (--one.people) return;
          all.delete(jobId);
          end.abort(left());
        };
        signal?.addEventListener('abort', no, { once: true });
        preview.then(done, fail).finally(() => signal?.removeEventListener('abort', no));
      });
    },
    /** The shop is another one, or the page goes away. */
    stop(reason: Error) { for (const { end } of all.values()) end.abort(reason); all.clear(); },
  };
}
