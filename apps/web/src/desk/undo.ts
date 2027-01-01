// Taking one entry back. The shop tries it on a side copy first, and the person says yes to exactly what that showed.
import type { Role, UndoPreview } from '@1994/contract';
import { jobOf, type Now } from '../app/now';
import { stands, type Asked } from './history/asked';
import { may, ROLE } from './history/rights';

export type Undo =
  | { at: 'rest' }
  | { at: 'asking' }
  /** `timed` = its end can be judged with this browser's clock. */
  | { at: 'shown' | 'sending'; preview: UndoPreview; asked: Asked<string>; timed: boolean }
  /** What was shown does not count any more. Only a new question gives a new answer. */
  | { at: 'over'; why: 'moved' | 'ended' }
  /** No preview came. Asking for one changes nothing. */
  | { at: 'none' }
  /** The yes went out, and no clear answer came back. */
  | { at: 'silent' }
  | { at: 'sent' };

/** Only an entry that was added can be taken back, and only from the browser that sent it: the shop is asked by its number.
 *  One that the shop wrote down differently can be taken back too. The preview shows what really goes. */
export function canUndo(now: Pick<Now, 'mine' | 'page' | 'answers'>, jobId: string, role: Role = ROLE): boolean {
  const entry = now.mine.find((m) => m.id === jobId);
  const job = jobOf(now, jobId);
  return !!entry && job?.kind === 'add' && job.state === 'saved' && may(role, 'undo', true);
}

export function answered(preview: UndoPreview | undefined, target: string, shopId: string, clock: number): Undo {
  // One that names nothing, or is about another entry, cannot be said yes to.
  if (!preview?.gone.length || preview.targetJobId !== target) return { at: 'none' };
  // A preview that is over the moment it comes means that this clock is wrong. Then only the shop can judge its end.
  return { at: 'shown', preview, asked: { shopId, head: preview.expectedHead, about: target }, timed: Date.parse(preview.endsAt) > clock };
}

/** Looks again whether what is shown still counts. The same object comes back while it does. */
export function still(undo: Undo, now: Pick<Now, 'mine' | 'page' | 'answers' | 'shopId'>, clock: number): Undo {
  if (undo.at !== 'shown') return undo;
  if (stands(undo.asked, now, () => canUndo(now, undo.asked.about)) === 'no') return { at: 'over', why: 'moved' };
  if (undo.timed && Date.parse(undo.preview.endsAt) <= clock) return { at: 'over', why: 'ended' };
  return undo;
}

/** The job that takes this entry back, once it went out from here. The newest wish counts. */
export function undoOf(now: Pick<Now, 'mine' | 'page' | 'answers'>, target: string) {
  const wish = now.mine.find((m) => m.kind === 'undo' && m.of === target);
  return wish && jobOf(now, wish.id);
}
