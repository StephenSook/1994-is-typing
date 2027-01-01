// More tabs of one browser, with the real line, the real lock and the real form. Only the lock of the browser itself is a stand-in.
import { act } from '@testing-library/react';
import { createRoot } from 'react-dom/client';
import { useSyncExternalStore } from 'react';
import { vi } from 'vitest';
import { openLine } from '../../src/app/line';
import { atRest, openNow, type NowStore } from '../../src/app/now';
import { oneTab, type OneTab } from '../../src/app/oneTab';
import { customer } from '../../src/app/programs/sccv';
import { useLine, type Connect } from '../../src/app/useLine';
import { openSession, type Mine, type Session } from '../../src/session';
import { phone } from './real-line';

/** As the documentation of Web Locks says it: a steal ends the promise of the one before, and its code goes on. */
export function lockManager() {
  let held: { stolen: (why: unknown) => void } | undefined;
  return {
    free: () => !held,
    request: async (_: string, { steal }: LockOptions, run: (lock: Lock | null) => unknown) => {
      await null;
      if (held && !steal) return run(null);
      held?.stolen(new DOMException('Somebody else has it', 'AbortError'));
      const own: { stolen: (why: unknown) => void } = { stolen: () => undefined };
      const over = new Promise((_, fail) => { own.stolen = fail; });
      held = own;
      return Promise.race([over, Promise.resolve(run({} as Lock)).then(() => { if (held === own) held = undefined; })]);
    },
  };
}
export const settle = () => act(async () => { for (let n = 0; n < 12; n++) await new Promise<void>((done) => { setImmediate(done); }); });
/** The other tabs hear that something was written. */
export const written = () => act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: '1994:works' })));

export interface Tab { one: OneTab; now: NowStore; session: Session; save: (entry: Mine) => Promise<void>; line: ReturnType<typeof useLine>['line']; close: () => void }

const practise = () => Promise.reject(Error('No practice copy in this test'));

export function browser(locks: LockManager | undefined = lockManager() as never) {
  const all = phone();
  const open = async (): Promise<Tab> => {
    const one = oneTab(() => all.store as Storage, locks);
    const session = openSession(() => all.store, Date.now, undefined, '1994', { over: false, may: one.may });
    const now = openNow(atRest(true, session.mine(), session.toGo()));
    class Socket { onmessage = null; onclose = null; onerror = null; close = vi.fn(); send = vi.fn(); }
    const connect: Connect = async (options) => openLine({ ...options, ...all.stand, Socket: Socket as never });
    const tab = { one, now, session } as Tab;
    function Page() {
      useSyncExternalStore(now.subscribe, now.get);
      tab.line = useLine(connect, practise, session, now, customer, one).line;
      return null;
    }
    const root = createRoot(document.createElement('div'));
    tab.close = () => act(() => root.unmount());
    tab.save = async (entry) => { session.remember(entry); session.wait(entry); now.set({ mine: session.mine() }); await (await tab.line()).send(entry); };
    await act(async () => root.render(<Page />));
    await settle();
    return tab;
  };
  return { ...all, open };
}
