import type { JobInSnapshot, RecordRow } from '@1994/contract';
import type { Draft } from './entry';

type Seen = Pick<RecordRow, 'rowVersion' | 'hash'>;

/** Under this number the shop has a record now, and nothing proves that it is the one that was opened. */
export class OtherRecord extends Error {
  constructor(readonly row: RecordRow) { super('That number is another record now'); }
}

/**
 * Is this the record that was seen before? The number does not say so: a deleted one can be made again for somebody else, and that one has a higher
 * version too. Two things prove it. Nothing changed at all, letter for letter. Or it is exactly one version further, and the shop has a receipt of a
 * change of this very record for that very version of the book: versions never go down, and only a record that is there can be changed.
 */
export function sameRecord(seen: Seen, now: RecordRow, jobs: Iterable<JobInSnapshot> = []): boolean {
  if (now.rowVersion === seen.rowVersion) return now.hash === seen.hash;
  return now.rowVersion === seen.rowVersion + 1 && [...jobs].some(({ kind, state, receipt }) => kind === 'edit' && state === 'saved' && receipt?.kind === 'edit' && receipt.changedRowKey === now.key && receipt.rev === now.rev);
}

/**
 * The open record as the book has it now. A box that the person did not touch shows what the book has. Words of the person stay.
 * Where both changed the same box, the change keeps the version that was opened. So the shop still says that somebody else was there,
 * and nothing of the other person goes away without a question. Without a proof that it is the same record nothing is put in, and the page says so.
 * The same version can have fewer boxes than before, when this person may see less now.
 */
export function reread(draft: Draft, now: RecordRow | undefined, at: number, jobs?: Iterable<JobInSnapshot>): Draft {
  const { row: old, clash = [] } = draft;
  // It is gone, or another record is open by now. The shop says so when it is saved.
  if (!now || now.key !== old?.key) return draft;
  const seen = draft.seen ?? old;
  // A page that asked twice can hear the older answer last.
  if (now.rowVersion < seen.rowVersion) return { ...draft, at };
  if (!sameRecord(seen, now, jobs)) return { ...draft, at, newer: now };
  const of = (values: Draft['values'], key: string) => (Object.hasOwn(values, key) ? values[key]! : '');
  const other = Object.keys({ ...old.values, ...now.values }).filter((k) => of(old.values, k) !== of(now.values, k));
  const own = other.filter((k) => ![of(old.values, k), of(now.values, k)].includes(of(draft.values, k)));
  const both = [...new Set([...clash, ...own])];
  const values = { ...draft.values, ...Object.fromEntries(other.filter((k) => !own.includes(k)).map((k) => [k, of(now.values, k)])) };
  const { key, rowVersion, hash } = both.length ? old : now;
  return { ...draft, at, newer: undefined, seen: { rowVersion: now.rowVersion, hash: now.hash }, values, row: { key, rowVersion, hash, values: now.values }, ...(both.length && { clash: both, unsure: [...new Set([...draft.unsure, ...own])] }) };
}

/**
 * The person opens the record under this number again. The words that they had written come along, with a mark, when the record still has the name
 * that it had. For anybody else they stay out.
 */
export function openAgain({ values, row: old }: Pick<Draft, 'values' | 'row'>, now: RecordRow, shopId: string, at: number, name: string): Draft {
  const own = old && old.values[name] === now.values[name] ? Object.keys(values).filter((k) => values[k] !== (old.values[k] ?? '') && values[k] !== (now.values[k] ?? '')) : [];
  return { values: { ...now.values, ...Object.fromEntries(own.map((k) => [k, values[k]!])) }, row: now, shopId, at, unsure: own };
}
