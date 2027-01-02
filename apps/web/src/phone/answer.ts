import { JobAnswer, type CloudJob, type JobKind } from '@1994/contract';

// A bad reply does not tell us whether the database accepted the job.
export class UnclearAnswer extends Error {}
/** The database has no job with this number in this shop. */
export class NoSuchJob extends UnclearAnswer {}

/** It is about this entry, and its receipt is not: nobody can read it, or it is of another job or place. What `job` says counts, and it proves nothing. */
export class WrongReceipt extends UnclearAnswer { constructor(readonly job: JobAnswer) { super('Wrong receipt'); } }
/** A question wants all that can be read, also of such an answer. */
export const readable = (error: unknown): JobAnswer => { if (error instanceof WrongReceipt) return error.job; throw error; };

/** The entry that was asked about. draftId: only for one that was made from a draft. */
export interface Asked { id: string; shopId: string; kind?: JobKind; draftId?: string }

/** An answer whose receipt says nothing. Its version and its state count all the same: docs/plan/CONTRACT.md, rules 11 and 17. */
function withoutReceipt(data: unknown): JobAnswer | undefined {
  const { receipt: _, ...rest } = Object(data) as Partial<JobAnswer>;
  // The contract knows one reason for a saved entry without a receipt, so with that one the rest of it can be read.
  const read = JobAnswer.safeParse({ ...rest, receiptTooLarge: true }).data;
  return read && Object(data).receipt ? read : undefined;
}

/**
 * What the shop says about this entry. The answer of another shop, kind or entry says nothing.
 * Only a draft can be known under another number: when two phones send it, both get the one job that was accepted first.
 */
export function cloudAnswer(data: unknown, { id, shopId, kind, draftId }: Asked): JobAnswer {
  if (data === null) throw new NoSuchJob('No such job');
  const whole = JobAnswer.safeParse(data).data;
  const good = whole && whole.receipt?.place !== 'practice' && whole.receipt?.place !== 'old_pc' ? whole : undefined;
  const answer = good ?? withoutReceipt(data);
  if (!answer) throw new UnclearAnswer('Wrong job answer');
  const draft = answer.draftId;
  const same = answer.id === id ? !draftId || !draft || draft === draftId : !!draftId && draft === draftId;
  if (!same || answer.shopId !== shopId || (kind && answer.kind !== kind)) throw new UnclearAnswer('Wrong job answer');
  if (!good) throw new WrongReceipt(answer);
  return answer;
}

const CANNOT = new Set(['only_an_add', 'not_saved', 'changed_later', 'cannot_rebuild', 'index', 'preview_too_large']);
/**
 * What a refused preview of an undo means, by the word in `details`. cannot: this entry cannot be undone. new_head and new_preview: ask for another one.
 * again: it did not work this time. That is also so for a word that nobody here knows, because it says nothing about the entry.
 */
export const refusedPreview = (details: unknown): 'cannot' | 'new_head' | 'new_preview' | 'again' =>
  CANNOT.has(details as string) ? 'cannot' : details === 'book_moved' ? 'new_head' : details === 'no_preview' ? 'new_preview' : 'again';

/** The draft that an entry was made from. */
export const draftOf = (job: CloudJob) => ('draft' in job ? job.draft?.id : undefined);
