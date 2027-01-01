// Keeps what this page itself received while one entry of this visitor was typed, so that it can be watched again.
// In memory only. It goes with the line it came from, with the guest shop, with the right to see the old screen, and with the page.
import type { Form, JobInSnapshot } from '@1994/contract';
import { boxNow, settled, type Now, type NowStore } from '../app/now';
import type { OldPicture } from '../desk/types';
import { coverFor } from './covered';
import { changedRows, type Shot, type Tape } from './tape';

/** For all recordings together. The oldest goes first. */
export const BUDGET = 8_000_000;
/** What one moment takes beside its rows, with room to spare: 12,004 moments of one row each took 454 bytes apiece, and 161 of them are the row. */
const SHOT = 400;

/** A recording while it is made. */
interface Reel extends Omit<Tape, 'first' | 'shots'> {
  first?: OldPicture;
  shots: Shot[];
  /** The last thing that was said of this entry. */
  state: JobInSnapshot['state'];
  version: number;
  /** The picture that stood there before this try. It can show the entry before, so it is never kept. */
  old?: OldPicture;
  /** The last picture that was looked at, and the last one that was kept. */
  raw?: OldPicture;
  last?: OldPicture;
  /** On the clock that nobody can set. */
  zero: number;
  /** Nothing is added any more. */
  shut?: boolean;
  /** The replay, once the old program was done with the entry. Nothing is shown before that. */
  done?: Tape;
  over?: boolean;
  size: number;
}

/** The steps of one try, in their order. Each of them is one version. */
const stepOf = (job: Pick<JobInSnapshot, 'state'>) => (job.state === 'typing' ? 0 : job.state === 'checking' ? 1 : settled(job as JobInSnapshot) ? 2 : -1);

/** Is this still the try that was recorded? One that waits again, or that has made more steps than one try has, is another one. */
function sameTry(reel: Reel, job: JobInSnapshot): boolean {
  const more = job.stateVersion - reel.version;
  if (more <= 0) return true;
  // What is saved can only be taken back. Everything else can be typed again.
  if (reel.over) return reel.state === 'saved' || reel.state === 'undone';
  const steps = stepOf(job) - stepOf(reel);
  return steps > 0 && more <= steps;
}

interface Clock { /** Milliseconds that only go up. */ runs(): number; wall(): number }

/** Watches one line until it is closed, and puts the way to its tapes into the store. Gives the way to stop, which also throws away what it kept. */
export function film(store: NowStore, form: Form, clock: Clock = { runs: () => performance.now(), wall: Date.now }, budget = BUDGET): () => void {
  const cover = coverFor(form);
  const reels = new Map<string, Reel>();
  let used = 0;
  let shopId: string | undefined;
  let last: Now['page'] = null;

  const drop = (id: string) => { used -= reels.get(id)?.size ?? 0; reels.delete(id); };
  const wipe = () => { reels.clear(); used = 0; last = null; };

  function add(reel: Reel, shot: Shot, size: number) {
    reel.size += size;
    used += size;
    while (used > budget && reels.size > 1) drop(reels.keys().next().value!);
    // It is the only one left and too long by itself. Its beginning stays, and it says that there was more.
    if (used > budget) { reel.shut = true; reel.whole = false; reel.size -= size; used -= size; return; }
    reel.shots.push(shot);
  }

  /** One picture of a try that goes on now. */
  function keep(reel: Reel, now: Now, screen: OldPicture) {
    const state = reel.state as Shot['state'];
    const typed = boxNow(now);
    const box = typed?.jobId === reel.jobId ? typed.key : undefined;
    const before = reel.shots.at(-1);
    if (reel.raw === screen && (!before || (before.box === box && before.state === state))) return;
    let { last: picture } = reel;
    if (reel.raw !== screen) {
      reel.raw = screen;
      const covered = cover(screen);
      // It begins with the empty form of a new picture. Until then the record of somebody else can still stand there.
      if (!reel.first && (!covered?.empty || screen === reel.old)) return;
      if (!covered) {
        // While it is typed this is a hole. After that the program goes on to other screens, and the replay ends.
        if (state === 'typing') reel.whole = false; else reel.shut = true;
        return;
      }
      picture = covered.picture;
    }
    if (!picture) return;
    if (!reel.first) {
      reel.first = reel.last = picture;
      reel.zero = clock.runs();
      reel.began = clock.wall();
      return add(reel, { at: 0, rows: new Uint8Array(), cursor: picture.cursor, box, state }, SHOT + picture.cells.length + picture.colours.length);
    }
    const rows = changedRows(reel.last!, picture);
    const moved = picture.cursor.some((n, i) => n !== reel.last!.cursor[i]);
    if (!rows.length && !moved && before!.box === box && before!.state === state) return;
    reel.last = picture;
    add(reel, { at: clock.runs() - reel.zero, rows, cursor: picture.cursor, box, state }, SHOT + rows.length);
  }

  const look = () => {
    const now = store.get();
    const { page } = now;
    if (now.shopId !== shopId || now.link === 'ended' || !now.sees) { wipe(); shopId = now.shopId; }
    if (now.link === 'ended' || !now.sees) return;
    const before = last;
    last = page;
    for (const id of reels.keys()) if (!now.mine.some((e) => e.id === id)) drop(id);
    if (!page) return;
    for (const { id, sample } of now.mine) {
      const job = page.jobs.get(id);
      if (sample || !job) continue;
      let reel = reels.get(id);
      if (reel && !sameTry(reel, job)) { drop(id); reel = undefined; }
      const goes = job.state === 'typing' || job.state === 'checking';
      if (!reel) {
        if (job.state !== 'typing') continue;
        reel = { jobId: id, state: job.state, version: job.stateVersion, old: before?.shopId === page.shopId ? before.screen : page.screen, began: 0, zero: 0, shots: [], whole: true, size: 0 };
        reels.set(id, reel);
      }
      if (reel.over) { if (job.stateVersion > reel.version) { reel.state = job.state; reel.version = job.stateVersion; } continue; }
      const gap = page.needSnapshot || page.needFullScreen;
      // What was missed before the empty form stood there is no part of the replay.
      if (gap && reel.first) reel.whole = false;
      if (job.stateVersion > reel.version) {
        // The end of the typing is only known when the very next step was seen.
        if (reel.state === 'typing' && reel.first && reel.whole && job.stateVersion === reel.version + 1) reel.typed = clock.runs() - reel.zero;
        reel.state = job.state;
        reel.version = job.stateVersion;
      }
      if (goes && !reel.shut && !gap && page.screen) keep(reel, now, page.screen);
      if (goes) continue;
      reel.over = true;
      // What was only needed to make it is not kept with it.
      reel.old = reel.raw = reel.last = undefined;
      const { first, began, shots, typed, whole } = reel;
      if (first && shots.length > 1) reel.done = { jobId: id, first, began, shots, typed, whole };
    }
  };
  const stop = store.subscribe(look);
  store.set({
    tapeOf(id): Tape | undefined {
      const { sees, link } = store.get();
      return sees && link !== 'ended' ? reels.get(id)?.done : undefined;
    },
  });
  return () => { stop(); wipe(); };
}
