// Opens the real page for a test. The test speaks as the machine, through the contract and the real store.
import { act, fireEvent, render } from '@testing-library/react';
import { vi, type Mock } from 'vitest';
import '../look/see';
import { Visit } from '../../src/app/Visit';
import type { Connect, Practise } from '../../src/app/useLine';
import { atRest, openNow, type Line, type Now } from '../../src/app/now';
import '../../src/phone/view/later';
import { machine, screen, snapshot } from '../../src/draft-assets/recorded';
import { dropDatabase } from '../../src/app/forget';
import { openSession, SAMPLE, type Mine } from '../../src/session';
import { loadWords } from '../../src/words';
import { storeOn } from '../map-store';

export const ID = '5fa9664a-42b8-4e89-b572-3596e1c9cede';
export const maria = { name: 'Sample, Maria', address: '12 Rua do Exemplo', city: 'Campinas', phone: '00195550101', postcode: '13010-000', state: 'SP', cic: '11122233344000' };
export const mine = (values: Record<string, string> = maria, more: Partial<Mine> = {}): Mine => ({
  id: ID, kind: 'add', formId: 'customer', formVersion: 1, values, send: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.toUpperCase()])), ...more,
});

// The letters of the old screen are a picture that only a browser can read. The tests of look/crt look at those.
vi.stubGlobal('fetch', () => new Promise(() => undefined));

const none = ['send', 'ask', 'cut', 'takeKeyboard', 'giveKeyboard', 'press', 'find', 'previewUndo', 'undo', 'restore', 'look', 'read', 'again', 'lookAgain', 'close'] as const;

interface Open {
  now?: Partial<Now>;
  entries?: Mine[];
  on?: boolean;
  /** False: a page that knows no address of an old computer. */
  connected?: boolean;
  line?: Partial<Line>;
  connect?: Connect;
  practise?: Practise;
  settings?: Record<string, string>;
  /** The same for the practice copy, as an earlier visit left it. */
  practiceSettings?: Record<string, string>;
  /** A test can fill this browser, and make room again. */
  room?: { full: boolean };
  /** False: a browser that forgets everything when the page is closed. */
  lasting?: boolean;
  /** Large windows begin in the room. Most tests are about the desk, so they sit down first. */
  standing?: boolean;
}

export async function openPage({ now = {}, entries = [], on = true, line: own = {}, connected = true, connect, practise = () => Promise.reject(Error('No practice copy in this test')), settings = {}, practiceSettings = {}, standing = false, room = { full: false }, lasting = true }: Open = {}) {
  const kept = new Map<string, string>();
  // Each test is a new browser, also for the note about its one example. The page of the test before can be busy with it still.
  await vi.waitFor(() => dropDatabase(SAMPLE));
  const session = openSession(() => storeOn(kept, { lasting, setItem: (n, v) => { if (room.full) throw new DOMException('no room', 'QuotaExceededError'); kept.set(n, v); } }), Date.now, () => ID);
  // Without an entry of its own the page would send its example. A test that wants that one asks for it.
  session.keepSample(entries.find((e) => e.sample)?.id ?? 'none');
  for (const entry of entries) session.remember(entry);
  for (const [name, value] of Object.entries(settings)) session.keepSetting(name, value);
  for (const [name, value] of Object.entries(practiceSettings)) session.practice().keepSetting(name, value);
  const store = openNow({ ...atRest(true, session.mine(), 0), shop: true, link: 'opening', ...now });
  const line = { ...Object.fromEntries(none.map((name) => [name, vi.fn(async () => undefined)])), ...own } as unknown as Record<(typeof none)[number], Mock>;
  const say = machine(store);
  const words = await loadWords('en');
  const hear = (...events: Parameters<typeof say>) => act(async () => say(...events));
  const view = await act(async () => render(<Visit begin={() => ({ session, store })} connect={connected ? connect ?? (async () => line as unknown as Line) : null} practise={practise} words={words} />));
  // The desk is loaded after the phone.
  const wait = (what: string) => vi.waitFor(() => { const el = view.container.querySelector<HTMLElement>(what); if (!el) throw Error('The desk is still loading'); return el; }, { timeout: 5000 });
  const first = await wait('.bar button, [data-tape="sit"]');
  if (first.dataset.tape && !standing) {
    act(() => void fireEvent.click(first));
    await wait('.bar button');
    // The camera needs a moment. Then the room is out of the way, and the old screen is on the page once.
    await wait('.room-place[data-away]');
  }
  if (on) await hear(snapshot(), screen('main-menu'));
  return { ...view, session, store, line, hear };
}
