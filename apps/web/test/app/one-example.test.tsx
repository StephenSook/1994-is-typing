// Two tabs of a new visitor become ready in the same moment. The old program gets one example, not two.
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { forgetBrowser } from '../../src/app/forget';
import { atRest, openNow, type Line } from '../../src/app/now';
import { customer, sccv } from '../../src/app/programs/sccv';
import { fieldsFor } from '../../src/app/reader';
import { useSample } from '../../src/app/useSample';
import { screen } from '../../src/draft-assets/recorded';
import { receive } from '../../src/phone/store';
import { initial } from '../../src/phone/page';
import { openSession, type Mine, type Session } from '../../src/session';
import { storeOn } from '../map-store';

const SHOP = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
const reader = { order: 'dmy', locale: 'en' } as const;
const fields = fieldsFor(customer, 'guest');
// The old screen stands there, so the page thinks that it is time for the example.
const page = { ...receive(initial(SHOP), { ...screen('main-menu'), shopId: SHOP, fence: 1, seq: 1 } as never, 1), power: 'on' as const, screen: {} as never };

beforeEach(() => forgetBrowser([]));
afterEach(() => { vi.restoreAllMocks(); return forgetBrowser([]); });

/** One tab. What another tab wrote a moment ago is not in its store yet: a browser needs some time to carry it over. */
function tab(session: Session = openSession(() => storeOn(new Map()))) {
  const store = openNow({ ...atRest(true, [], 0), link: 'open', page });
  const send = vi.fn(async (_: Mine) => undefined);
  const line = async () => ({ send }) as unknown as Line;
  const view = renderHook(({ busy }) => useSample({ now: store.get(), store, session, line, form: customer, fields, fixed: sccv.fixed, reader, busy }), { initialProps: { busy: false } });
  return { session, send, view };
}
const settle = () => new Promise((done) => { setTimeout(done, 120); });

it('two tabs that look in the same moment send one example', async () => {
  const [a, b] = [tab(), tab()];
  await waitFor(() => expect(a.send.mock.calls.length + b.send.mock.calls.length).toBeGreaterThan(0));
  await settle();
  expect([...a.send.mock.calls, ...b.send.mock.calls].map(([e]) => [e.sample, e.values.name])).toEqual([[true, 'Sample, Maria']]);
  // The one that sent nothing says nothing of an example of its own.
  expect([a, b].map(({ session }) => session.mine().length).sort()).toEqual([0, 1]);
});

it('the practice copy has an example of its own, and so has the next visitor', async () => {
  const session = openSession(() => storeOn(new Map()));
  for (const own of [session, session.practice()]) {
    const { send } = tab(own);
    await waitFor(() => expect(send).toHaveBeenCalledOnce());
  }
  await forgetBrowser(session.end());
  const next = tab();
  await waitFor(() => expect(next.send).toHaveBeenCalledOnce());
});

it('a line that broke right after the tab got the example does not cost it', async () => {
  const open = indexedDB.open.bind(indexedDB);
  let broke = false;
  // It breaks while the tab waits for the answer.
  vi.spyOn(indexedDB, 'open').mockImplementationOnce((...args) => { broke = true; one.view.rerender({ busy: true }); return open(...args); });
  const one = tab();
  const { send, view } = one;
  await waitFor(() => expect(broke).toBe(true));
  await settle();
  expect(send).not.toHaveBeenCalled();
  view.rerender({ busy: false });
  await waitFor(() => expect(send).toHaveBeenCalledOnce());
});
