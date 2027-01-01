// This phone keeps a short list. What a shop has taken falls out of it, and then a list for closing time has to say that something is missing.
import type { NowStore } from '../app/now';
import type { Mine, Session } from '../session';

/** session.ts keeps no more entries than this, and above it only those that no shop has. A test holds the two together. */
export const KEPT = 12;
const NOTE = 'gone';

interface Note { shopId?: string; at: number }

/** Looks at the list after each change, also one that another tab made, and writes down what fell out of it. Gives the way to stop. */
export function watchList(store: NowStore, session: Session): () => void {
  let seen: readonly Mine[] = store.get().mine;
  // A note that cannot be read is no note.
  const note = () => { try { return JSON.parse(session.setting(NOTE) ?? 'null') as Note | null; } catch { return null; } };
  const stop = store.subscribe(() => {
    const { mine, shopId: here } = store.get();
    if (mine === seen) return;
    const before = seen;
    seen = mine;
    const kept = session.mine();
    if (kept.length < KEPT) return;
    for (const { id, shopId, at, taken, sample, kind } of before) {
      // What goes away with a shop that is over belongs to no list any more.
      if (!taken || sample || shopId !== here || at === undefined || (kind !== 'add' && kind !== 'edit') || kept.some((e) => e.id === id)) continue;
      const old = note();
      if (!old || old.shopId !== shopId || old.at < at) session.keepSetting(NOTE, JSON.stringify({ shopId, at } satisfies Note));
    }
  });
  store.set({ gone: () => { const old = note(); return old && old.shopId === store.get().shopId ? old.at : undefined; } });
  return stop;
}
