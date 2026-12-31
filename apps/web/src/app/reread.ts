import type { RecordRow } from '@1994/contract';
import type { Draft } from './entry';

/**
 * The open record as the book has it now. A box that the person did not touch shows what the book has. Words of the person stay.
 * Where both changed the same box, the change keeps the version that was opened. So the shop still says that somebody else was there,
 * and nothing of the other person goes away without a question.
 */
export function reread(draft: Draft, now: RecordRow | undefined, at: number): Draft {
  const { row: old, clash = [] } = draft;
  // It is gone, or another record is open by now. The shop says so when it is saved.
  if (!now || now.key !== old?.key) return draft;
  if (now.rowVersion <= old.rowVersion) return { ...draft, at };
  const of = (values: Draft['values'], key: string) => (Object.hasOwn(values, key) ? values[key]! : '');
  const other = Object.keys({ ...old.values, ...now.values }).filter((k) => of(old.values, k) !== of(now.values, k));
  const own = other.filter((k) => ![of(old.values, k), of(now.values, k)].includes(of(draft.values, k)));
  const both = [...new Set([...clash, ...own])];
  const values = { ...draft.values, ...Object.fromEntries(other.filter((k) => !own.includes(k)).map((k) => [k, of(now.values, k)])) };
  const { key, rowVersion, hash } = both.length ? old : now;
  return { ...draft, at, values, row: { key, rowVersion, hash, values: now.values }, ...(both.length && { clash: both, unsure: [...new Set([...draft.unsure, ...own])] }) };
}
