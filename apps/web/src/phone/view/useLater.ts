import { useEffect, useState, useSyncExternalStore } from 'react';

type Parts = typeof import('./later');
/** The one place that asks for the file. */
export const laterParts = () => import('./later');
/** `failed` = they did not come. Then the page works with its plain words and offers another try. */
interface Later { parts?: Parts; failed?: boolean }

let now: Later = {};
let asking = false;
const heard = new Set<() => void>();
const tell = (next: Later) => { now = next; for (const run of heard) run(); };
const listen = (run: () => void) => { heard.add(run); return () => void heard.delete(run); };

/** Asks for the other parts of the phone. False: they are still not there. */
async function bring(): Promise<boolean> {
  if (now.parts) return true;
  if (asking) return false;
  asking = true;
  try { tell({ parts: await laterParts() }); } catch { tell({ failed: true }); }
  asking = false;
  return !!now.parts;
}

/** Brings them at once. A phone that has just lost its line asks again after each tap, after a while, and when the signal comes back. */
export function useLater(tap: unknown): Later {
  const later = useSyncExternalStore(listen, () => now);
  const [n, setN] = useState(0);
  useEffect(() => { void bring(); }, [tap, n]);
  useEffect(() => {
    if (!later.failed) return;
    const again = () => setN((was) => was + 1);
    const timer = setInterval(again, 10000);
    window.addEventListener('online', again);
    return () => { clearInterval(timer); window.removeEventListener('online', again); };
  }, [later.failed]);
  return later;
}

/** The person asks for them. Safari remembers that a file did not come until the page is loaded anew, so then that happens, when nothing would be lost by it. */
export async function bringAgain(mayReload: () => boolean) { if (!(await bring())) await reloadPage(mayReload); }
export async function reloadPage(may: () => boolean) {
  if (!may()) return;
  // Only when the page itself can be had. Otherwise there would be nothing instead of little.
  // The person can have begun to write meanwhile, so the form is looked at once more.
  if (await fetch(location.href, { cache: 'no-store' }).then((r) => r.ok, () => false) && may()) location.reload();
}
