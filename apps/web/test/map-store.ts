import type { Mine, Store } from '../src/session';

/** A stand-in for localStorage on a map that the test can look into. `own` = what this one does in its own way. */
export const storeOn = (all: Map<string, string>, own: Partial<Omit<Store, 'length'>> = {}): Store => ({
  getItem: (n) => all.get(n) ?? null, setItem: (n, v) => void all.set(n, v), removeItem: (n) => void all.delete(n), key: (n) => [...all.keys()][n] ?? null, ...own,
  get length() { return all.size; },
});

/** One list of entries as it stands in the store, read without the code that wrote it. The oldest is the first one. */
export const listIn = (all: ReadonlyMap<string, string>, part: 'mine' | 'waiting') =>
  [...all].filter(([key]) => key.startsWith(`1994:${part}:`)).map(([, text]) => JSON.parse(text) as { at: number; it: Mine }).sort((a, b) => a.at - b.at).map(({ it }) => it);
