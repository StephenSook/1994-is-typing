// "Try to fool it": a visitor gets in the way of one entry of the practice copy, and this writes down what really came of it.
// The attacks are done here. What stops them is the same code that every entry goes through, and it is told nothing.
import type { LiveEvent } from '@1994/contract';
import { attack, type Change, type FileAttack } from './attacks';
import { Refusal } from './checker';
import { Stop } from './driver';
import type { Hand } from './practice';

export type Trick = FileAttack | 'power';

/** What stopped it. field = the file holds another word than was asked for. missing = no new record. old = an old record is not as before.
 *  check = the checker said no for another reason. program = the old program itself went no further, so the checker was not asked.
 *  cut = the power was off, and nothing of that try was kept. */
export type Finding =
  | { by: 'field'; key: string; asked: string; found: string }
  | { by: 'missing' | 'check' | 'program' | 'cut' }
  | { by: 'old'; row: string };
export interface Report {
  /** The entry that it is about. */
  id: string;
  trick: Trick;
  /** ready = the entry is still being typed. done = changed, and not looked at yet. stopped = found. through = it was saved all the same: a fault of ours. */
  state: 'ready' | 'done' | 'stopped' | 'through';
  change?: Change;
  /** The box that was being typed when the power went. */
  box?: string;
  finding?: Finding;
}
export interface Tricks {
  /** The next entry that the visitor sends gets it. */
  arm(trick: Trick | undefined): void;
  get(): Report | undefined;
  subscribe(run: () => void): () => void;
}

/** The box the power goes in, and how long after its first letter. Everybody has to fill it in, and it is long enough to be cut in the middle. */
const CUT_IN = 'postcode';
const CUT_AFTER = 90;

/** Nothing when it was no question of the file at all, such as a browser that is full. */
function findingOf({ error, cut, own, draft }: Parameters<Hand['stopped']>[0]): Finding | undefined {
  if (cut) return { by: 'cut' };
  if (error instanceof Stop) return { by: 'program' };
  if (!(error instanceof Refusal)) return undefined;
  if (own?.code === 'old_row') return { by: 'old', row: own.about };
  if (own?.code === 'new_row') return { by: 'missing' };
  if (draft?.kind === 'add') {
    const key = error.about;
    const [asked, found] = [draft.asked[key], draft.found[key]];
    if (asked !== undefined && found !== undefined && asked !== found) return { by: 'field', key, asked, found };
  }
  return { by: 'check' };
}

export function openTricks({ meddle, cut }: { meddle(id: string, hand: Hand): void; cut(): Promise<void> }) {
  let next: Trick | undefined;
  let report: Report | undefined;
  const heard = new Set<() => void>();
  const tell = (now: Report | undefined) => { report = now; for (const run of heard) run(); };
  const more = (change: Partial<Report>) => { if (report) tell({ ...report, ...change }); };

  return {
    face: {
      arm(trick) { next = trick; },
      get: () => report,
      subscribe(run) { heard.add(run); return () => void heard.delete(run); },
    } satisfies Tricks as Tricks,
    /** An entry goes out. When a trick waits, it is for this one. */
    sends(id: string) {
      if (!next) return;
      const trick = next;
      next = undefined;
      tell({ id, trick, state: 'ready' });
      meddle(id, {
        touch(files) {
          if (trick === 'power') return files;
          const done = attack(trick, files);
          more({ state: 'done', change: done.change });
          return done.files;
        },
        stopped(why) {
          const finding = findingOf(why);
          // It never came to the trick, or something else was in the way. Then there is nothing to tell about it.
          if (report?.state !== 'done' || !finding) return tell(undefined);
          more({ state: 'stopped', finding });
        },
        // An entry that was kept before the power went is a good one. After any of the others it is a fault, and the page has to say so.
        kept() { if (trick === 'power') tell(undefined); else more({ state: 'through' }); },
      });
    },
    /** The practice copy said something. The power goes while a box is being typed. */
    hears(event: LiveEvent) {
      if (report?.trick !== 'power' || report.state !== 'ready' || event.t !== 'box' || event.jobId !== report.id || event.key !== CUT_IN || event.phase !== 'started') return;
      const { id } = report;
      setTimeout(() => {
        if (report?.id !== id || report.state !== 'ready') return;
        more({ state: 'done', box: CUT_IN });
        void cut().catch((error: unknown) => { console.warn(error); });
      }, CUT_AFTER);
    },
  };
}
