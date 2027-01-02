// One tab of this browser works. Every other one shows a line and a button, sends nothing and writes nothing.
// A lock of the browser says that somebody works. A note in the store says who, because a page that was frozen wakes up before it hears that its lock is gone.
const LOCK = '1994:works';

export interface OneTab {
  /** Asked before each thing that is written and each thing that is sent. */
  may(): boolean;
  /** Hears whether this tab works, as soon as that is known and after each change. */
  watch(heard: (works: boolean) => void): () => void;
  /** The person taps "Use it here". */
  take(): void;
  /** The note went with everything else. Without it a tab that slept would think that it still works. */
  again(): void;
}

/** A page that shares its store with nobody, such as one in a test. */
export const alone: OneTab = { may: () => true, watch(heard) { heard(true); return () => undefined; }, take: () => undefined, again: () => undefined };

export function oneTab(open: () => Storage = () => localStorage, locks: LockManager | undefined = navigator.locks): OneTab {
  const me = crypto.randomUUID();
  const all = new Set<(works: boolean) => void>();
  /** Nothing: the browser has not said yet. */
  let works: boolean | undefined;
  /** Tells the browser that this tab is done with the lock. */
  let letGo: (() => void) | undefined;
  // A browser that keeps nothing has the lock alone.
  const note = () => { try { return open().getItem(LOCK); } catch { return null; } };
  // Where there is no room for a note there is also none of the tab before.
  const sign = () => { try { open().setItem(LOCK, me); } catch { try { open().removeItem(LOCK); } catch { /* The lock still counts. */ } } };

  function set(next: boolean) {
    if (works === next) return;
    works = next;
    if (next) sign();
    for (const heard of all) heard(next);
  }
  function stop() { set(false); letGo?.(); letGo = undefined; }
  function ask(steal: boolean) {
    if (works) return;
    // An old browser without locks: the tab that came last works, and the others hear of its note.
    if (!locks) return set(true);
    locks.request(LOCK, steal ? { steal } : { ifAvailable: true }, (lock) => (lock ? new Promise<void>((done) => { letGo = done; set(true); }) : set(false)))
      .catch(() => { letGo = undefined; set(false); });
  }
  const may = () => {
    if (works && (note() ?? me) !== me) stop();
    return !!works;
  };

  ask(false);
  window.addEventListener('storage', may);
  // A page that is put away keeps no lock, or the next one would find it taken. It asks again when it comes back.
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', (e) => { if (e.persisted) ask(false); });
  // The other tab may be closed by now. Then the one that the person looks at goes on by itself.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !may() && locks) ask(false); });
  return { may, watch(heard) { all.add(heard); if (works !== undefined) heard(works); return () => void all.delete(heard); }, take: () => ask(true), again() { if (works) sign(); } };
}
