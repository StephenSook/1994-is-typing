// Weighs one word about an entry against what was heard before. It comes with the line, because nobody says a word before that.
import type { JobInSnapshot } from '@1994/contract';
import type { Proof } from './proofs';

/** The same content is the same text. No order means anything: neither the one of the boxes nor the one of the names in them. */
const plain = (value: unknown): unknown => (Array.isArray(value) ? value.map((v) => JSON.stringify(plain(v))).sort()
  : value !== null && typeof value === 'object' ? Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, v]) => [key, plain(v)]) : value);

/** The receipt of an answer as one text. */
export const textOf = (receipt: unknown) => JSON.stringify(plain(receipt));

/**
 * Writes down a word about an entry. False: it is older than one that was heard already, and nothing changed.
 * One version has one state, and under the same rights one reason and one receipt. What is left out of a word is compared with nothing.
 */
export function note(book: Map<string, Proof>, { id, stateVersion: version }: JobInSnapshot, { state, reason, rest }: Omit<Proof, 'version' | 'torn'>): boolean {
  const old = book.get(id);
  if (old && old.version > version) return false;
  const same = old?.version === version ? old : undefined;
  if (same?.torn) return true;
  const other = (a?: string, b?: string) => a !== undefined && b !== undefined && a !== b;
  if (other(same?.state, state) || other(same?.reason, reason) || other(same?.rest, rest)) book.set(id, { version, torn: true });
  else book.set(id, { ...same, version, ...(state && { state }), ...(reason !== undefined && { reason }), ...(rest !== undefined && { rest }) });
  return true;
}
