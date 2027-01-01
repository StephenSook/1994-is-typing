import { JobAnswer, type CloudJob, type JobKind } from '@1994/contract';

// A bad reply does not tell us whether the database accepted the job.
export class UnclearAnswer extends Error {}
/** The database has no job with this number in this shop. */
export class NoSuchJob extends UnclearAnswer {}

/** The entry that was asked about. draftId: only for one that was made from a draft. */
export interface Asked { id: string; shopId: string; kind?: JobKind; draftId?: string }

/**
 * A saved undo or restore whose receipt nobody can read. It changed other entries, so that it is saved has to count all the same. There is no proof in it.
 * Of every other entry such an answer says nothing, and it is asked again.
 */
function withoutReceipt(data: unknown): JobAnswer | undefined {
  const { receipt: _, ...rest } = Object(data) as Partial<JobAnswer>;
  if (rest.state !== 'saved' || (rest.kind !== 'undo' && rest.kind !== 'restore')) return undefined;
  // The contract knows one reason for a saved entry without a receipt, so with that one the rest of it can be read.
  const read = JobAnswer.safeParse({ ...rest, receiptTooLarge: true }).data;
  return read && { ...read, receiptTooLarge: undefined };
}

/**
 * What the shop says about this entry. The answer of another shop, kind or entry says nothing.
 * Only a draft can be known under another number: when two phones send it, both get the one job that was accepted first.
 */
export function cloudAnswer(data: unknown, { id, shopId, kind, draftId }: Asked): JobAnswer {
  if (data === null) throw new NoSuchJob('No such job');
  const whole = JobAnswer.safeParse(data).data;
  const elsewhere = whole?.receipt && whole.receipt.place !== 'cloud';
  const answer = whole && !elsewhere ? whole : withoutReceipt(data);
  if (!answer) throw new UnclearAnswer(elsewhere ? 'Wrong receipt' : 'Wrong job answer');
  const draft = answer.draftId;
  const same = answer.id === id ? !draftId || !draft || draft === draftId : !!draftId && draft === draftId;
  if (!same || answer.shopId !== shopId || (kind && answer.kind !== kind)) throw new UnclearAnswer('Wrong job answer');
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
