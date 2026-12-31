// Keeps what this page itself received while one entry of this visitor was typed, so that it can be watched again.
// In memory only. It goes with the line it came from, with the guest shop, and with the page.
import { boxNow, settled, type Now, type NowStore } from '../app/now';
import type { Shot, Tape } from './tape';

/** As many as the phone lists. */
const MOST_TAPES = 12;
/** More than ten minutes of typing without a pause. */
const MOST_SHOTS = 20000;

/** Watches one line until it is closed, and puts the way to its tapes into the store. Gives the way to stop, which also throws away what it kept. */
export function film(store: NowStore, clock: () => number = Date.now): () => void {
  const tapes = new Map<string, Tape>();
  let shopId: string | undefined;
  let last: Now['page'] = null;

  function begin(id: string, version: number, seen: boolean) {
    tapes.delete(id);
    const tape: Tape = { jobId: id, version, began: clock(), shots: [], whole: seen, over: false };
    tapes.set(id, tape);
    if (tapes.size > MOST_TAPES) tapes.delete([...tapes.keys()][0]!);
    return tape;
  }

  const look = () => {
    const now = store.get();
    const { page } = now;
    const before = last;
    if (now.shopId !== shopId || now.link === 'ended') { tapes.clear(); shopId = now.shopId; last = null; }
    if (now.link === 'ended') return;
    last = page;
    // The same rule as the live screen: a page that may not see the old screen keeps nothing of it.
    if (!page || !now.sees) return;
    for (const { id, sample } of now.mine) {
      const job = page.jobs.get(id);
      let tape = tapes.get(id);
      if (sample || !job) continue;
      if (settled(job)) { if (tape) tape.over = true; continue; }
      if (job.state !== 'typing' && job.state !== 'checking') continue;
      if (!tape || (job.state === 'typing' && job.stateVersion > tape.version)) {
        // Only who saw it wait saw its first letter too.
        const sawItWait = before?.shopId === page.shopId && !before.needSnapshot && before.jobs.get(id)?.state !== 'typing';
        tape = begin(id, job.stateVersion, job.state === 'typing' && sawItWait);
      }
      if (page.needSnapshot || page.needFullScreen || tape.shots.length >= MOST_SHOTS) { tape.whole = false; continue; }
      if (!page.screen) continue;
      const typed = boxNow(now);
      const shot: Shot = { at: clock(), screen: page.screen, box: typed?.jobId === id ? typed.key : undefined, state: job.state };
      const had = tape.shots.at(-1);
      if (had?.screen !== shot.screen || had.box !== shot.box || had.state !== shot.state) tape.shots.push(shot);
    }
  };
  const stop = store.subscribe(look);
  store.set({ tapeOf(id) { const tape = tapes.get(id); return tape?.over && tape.shots.length > 1 ? tape : undefined; } });
  return () => { stop(); tapes.clear(); };
}
