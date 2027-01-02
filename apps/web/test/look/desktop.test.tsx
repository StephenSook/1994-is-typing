import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { ID, mine, openPage } from '../app/open-page';
import { plain } from './see';
import { BAR, COLUMN, layoutFor, slabOf } from '../../src/desk/useSize';
import { offered } from '../../src/desk/OldKeys';
import { job, receiptFor, screen as oldScreen } from '../../src/draft-assets/recorded';
import { PICTURES, rowsOf, type PictureName } from '../../src/look/desktop/pixels';
import { IDLE_MS } from '../../src/look/desktop/idle';
import { THEMES } from '../../src/look/desktop/themes';
import { keepIn, programZoom, reduce, tidy, WINDOW_IDS, WINDOWS } from '../../src/look/desktop/windows';
import { loadWords } from '../../src/words';
import { ripe } from '../app/ripe';

const { t } = await loadWords('en');
const phoneCss = readFileSync(join(import.meta.dirname, '../../src/phone/view/phone.css'), 'utf8');
const size = (width: number, height: number) => act(() => { Object.assign(window, { innerWidth: width, innerHeight: height }); window.dispatchEvent(new Event('resize')); });
beforeEach(() => size(1440, 900));

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number]; return (x + 0.05) / (y + 0.05); };

it('every theme can be read', () => {
  expect(contrast('#ffffff', '#777777')).toBeCloseTo(4.48, 1);
  expect(new Set(THEMES.map((t) => t.key)).size).toBe(8);
  const css = readFileSync(join(import.meta.dirname, '../../src/look/desktop/themes.css'), 'utf8');
  // The first desk needs no name. A desk without a rule of its own would look like that one, so its rule must be there.
  const coloursOf = (key: string) => {
    const rule = css.split(key === 'shop' ? '\n.desk {' : `\n.desk[data-colours='${key}'] {`)[1]?.split('\n}')[0] ?? '';
    const colour = (name: string) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(rule)![1]!;
    return { key, paper: colour('paper'), ink: colour('ink'), soft: colour('soft'), head: colour('head'), desk: colour('desk'), focus: colour('focus') };
  };
  const all = THEMES.map((theme) => coloursOf(theme.key));
  expect(css.match(/data-colours=/g), 'no rule for a desk that nobody can choose').toHaveLength(7);
  expect(new Set(all.map((t) => t.desk)).size, 'eight that can be told apart').toBe(8);
  for (const t of all) {
    for (const [ink, paper] of [[t.ink, t.paper], [t.soft, t.paper], [t.ink, t.head], [t.soft, t.head]] as const) expect(contrast(ink, paper), `${t.key} ${ink} on ${paper}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.focus, t.paper), `${t.key} focus`).toBeGreaterThanOrEqual(3);
  }
});

it('every colour pair of the phone can be read', () => {
  const colour = (name: string) => new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(phoneCss)![1]!;
  const pairs = [['text', 'ok-soft'], ['ok', 'ok-soft'], ['warn', 'warn-soft'], ['stop', 'stop-soft'], ['text', 'link']] as const;
  for (const [a, b] of pairs) expect(contrast(colour(a), colour(b)), `${a} on ${b}`).toBeGreaterThanOrEqual(4.5);
  expect(phoneCss).toContain("[data-phase='started'] .row-label { color: #3a3300; }");
  expect(contrast('#3a3300', colour('link'))).toBeGreaterThanOrEqual(4.5);
  for (const name of ['text', 'muted', 'action', 'action-press', 'warn', 'stop', 'old-blue']) expect(contrast(colour(name), '#ffffff'), name).toBeGreaterThanOrEqual(4.5);
  expect(contrast(colour('field-line'), '#ffffff')).toBeGreaterThanOrEqual(3);
});

it('the small pictures are whole', () => {
  for (const name of Object.keys(PICTURES) as PictureName[]) {
    const rows = rowsOf(name);
    expect(rows, name).toHaveLength(16);
    expect(new Set(rows.map((r) => r.length)).size, name).toBe(1);
    if (!name.startsWith('cat')) expect(rows[0], name).toHaveLength(16);
  }
});

it('every window opens from the menu and closes with Esc, by keyboard only', async () => {
  await openPage();
  const user = userEvent.setup();
  for (const [i, id] of WINDOW_IDS.entries()) {
    const title = t(WINDOWS[id].title);
    screen.getByRole('button', { name: 'Windows' }).focus();
    await user.keyboard('{ArrowDown}');
    for (let n = 0; n < i; n++) await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: title })).toHaveKeyboard();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: title })).toHaveKeyboard();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: title })).toBeNull();
    // The keyboard is back at the thing that opened the window: here the menu, and then the icon.
    expect(screen.getByRole('button', { name: 'Windows' })).toHaveKeyboard();
    document.querySelector<HTMLElement>(`[data-icon="${id}"]`)!.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: title })).toHaveKeyboard();
    await user.keyboard('{Escape}');
    expect(document.activeElement?.getAttribute('data-icon')).toBe(id);
  }
});

it('a window moves with the arrow keys and with the pointer', async () => {
  await openPage();
  const win = screen.getByRole('region', { name: 'The line' });
  const before = win.style.transform;
  const title = within(win).getByRole('button', { name: (n) => plain(n) === 'Move The line with the arrow keys' });
  fireEvent.keyDown(title, { key: 'ArrowRight' });
  expect(before).toBe('translate(16px, 20px)');
  expect(win.style.transform).toBe('translate(36px, 20px)');
  const bar = title.closest('header')!;
  bar.setPointerCapture = vi.fn();
  fireEvent.pointerDown(bar, { button: 0, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(bar, { clientX: 160, clientY: 130 });
  fireEvent.pointerUp(bar);
  fireEvent.pointerMove(bar, { clientX: 400, clientY: 400 });
  expect(win.style.transform).toBe('translate(96px, 50px)');
});

it('only the front window has stripes, and a touch brings a window to the front', async () => {
  const { container } = await openPage();
  const front = () => [...container.querySelectorAll('.win[data-front]')].map((w) => w.id);
  expect(front()).toEqual(['win-program']);
  fireEvent.pointerDown(screen.getByRole('region', { name: 'Shop files' }));
  expect(front()).toEqual(['win-files']);
});

it('a window can never be lost outside the desk', () => {
  expect(keepIn({ x: -4000, y: -50 }, 324, 1032, 860)).toEqual({ x: -264, y: 0 });
  expect(keepIn({ x: 4000, y: 4000 }, 324, 1032, 860)).toEqual({ x: 972, y: 820 });
  expect(reduce({ moved: {}, stack: ['line'] }, { do: 'front', id: 'proof' }).stack).toEqual(['line']);
});

it('nothing covers the old program when the page opens', () => {
  for (const [width, height] of [[1032, 860], [872, 680], [672, 728], [1512, 1040]] as const) {
    const { spots, open } = tidy(width, height);
    expect(open.at(-1)).toBe('program');
    expect(spots.program.x + WINDOWS.program.width).toBeLessThanOrEqual(width);
    for (const id of open.filter((o) => o !== 'program')) {
      const beside = spots[id].x + WINDOWS[id].width <= spots.program.x;
      const below = spots[id].y >= spots.program.y + 504;
      expect(beside || below, `${id} at ${width}`).toBe(true);
    }
  }
});

it('on a large screen the old program grows and still covers nothing', () => {
  const seen = [[1440, 900], [1680, 920], [1920, 950], [1920, 1080], [2560, 1300], [2560, 1440], [3840, 2160]].map(([w, h]) => {
    const slab = slabOf(w!, h!)!;
    const [width, height] = [w! - COLUMN[slab], h! - BAR];
    const zoom = programZoom(width, height);
    const { spots, open, icons } = tidy(width, height);
    const [across, down] = [640 * zoom + 20, 400 * zoom + 110];
    expect(spots.program.x + across, `${w} right edge`).toBeLessThanOrEqual(width);
    for (const id of ['line', 'files', 'proof'] as const) {
      const beside = spots[id].x + (id === 'proof' ? across : WINDOWS[id].width) <= spots.program.x;
      expect(beside || spots[id].y >= spots.program.y + down, `${w} ${id}`).toBe(true);
      expect(height - spots[id].y, `${w} ${id} shows some rows`).toBeGreaterThanOrEqual(open.includes(id) ? 215 : 0);
    }
    // Never a large empty desk: the first window begins near the edge, or the icons stand there.
    if (icons === 'edge') expect(Math.min(...open.map((id) => spots[id].x)), `${w} left side`).toBeLessThan(170);
    return [w, slab, zoom, icons];
  });
  expect(seen).toEqual([[1440, 'slab', 1, 'low'], [1680, 'slab', 1, 'low'], [1920, 'slab', 1, 'edge'], [1920, 'slab', 1.5, 'low'], [2560, 'big', 2, 'low'], [2560, 'big', 2, 'low'], [3840, 'big', 2, 'high']]);
});

it('the quote for a rewrite always comes back', async () => {
  await openPage();
  vi.useFakeTimers();
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Trash' }));
    const name = 'Rewrite, quote 2009.doc';
    for (let i = 0; i < 3; i++) {
      fireEvent.click(screen.getByRole('button', { name: 'Empty the trash' }));
      expect(screen.queryByText(name, { normalizer: plain })).toBeNull();
      act(() => { vi.advanceTimersByTime(1500); });
      expect(screen.getByText(name, { normalizer: plain })).toBeSeen();
    }
  } finally { vi.useRealTimers(); }
});

it('letter keys sleep while a field is in use, and can be switched off', async () => {
  await openPage();
  const user = userEvent.setup();
  const look = () => screen.getByRole('button', { name: 'Look' }).getAttribute('aria-expanded');
  await user.type(screen.getByRole('textbox', { name: 'Name' }), 'tt');
  expect(look()).toBe('false');
  act(() => (document.activeElement as HTMLElement).blur());
  await user.keyboard('t');
  expect(look()).toBe('true');
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('button', { name: 'Desk' }));
  await user.click(screen.getByRole('menuitemcheckbox', { name: 'Letter keys' }));
  act(() => (document.activeElement as HTMLElement).blur());
  await user.keyboard('t');
  expect(look()).toBe('false');
  // Esc is no letter. It goes on leading back.
  await user.keyboard('{Escape}');
  expect(document.querySelector<HTMLElement>('.desk')!.dataset.layout).toBe('room');
  await user.keyboard('z');
  expect(document.querySelector<HTMLElement>('.desk')!.dataset.layout).toBe('room');
});

it('T leads from the room to the colours of the desktop', async () => {
  await openPage({ standing: true });
  const user = userEvent.setup();
  await user.keyboard('t');
  expect(screen.getByRole('button', { name: 'Look' }).getAttribute('aria-expanded')).toBe('true');
  await user.click(screen.getByRole('menuitemcheckbox', { name: 'Blueprint' }));
  expect(document.querySelector<HTMLElement>('.desk')!.dataset.colours).toBe('blueprint');
});

it('N opens another entry only when the last one is settled, and never throws away words that are still needed', async () => {
  const { hear, session } = await openPage();
  const user = userEvent.setup();
  const heading = () => screen.queryByRole('heading', { name: 'New customer' });
  const letGo = () => act(() => (document.activeElement as HTMLElement).blur());
  for (const [box, text] of [['Name', 'Ann'], ['Postcode', '13010-000'], ['State', 'SP']] as const) await user.type(screen.getByRole('textbox', { name: box }), text);
  letGo();
  await user.keyboard('n');
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' }), 'nothing was sent yet').toHold('Ann');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await vi.waitFor(() => expect(session.mine()).toHaveLength(1));
  const { id } = session.mine()[0]!;
  const empty = () => screen.queryByRole<HTMLInputElement>('textbox', { name: 'Name' })?.value === '';
  const inMenu = async () => {
    await user.click(screen.getByRole('button', { name: 'Desk' }));
    const has = !!screen.queryByRole('menuitem', { name: 'Add another' });
    await user.keyboard('{Escape}');
    letGo();
    return has;
  };
  for (const state of ['waiting', 'typing', 'checking', 'refused'] as const) {
    await hear(job(id, state));
    expect(await inMenu(), state).toBe(false);
    await user.keyboard('n');
    expect(empty(), state).toBe(false);
  }
  // The recorded screen shows other words than this entry, so its receipt gets its own.
  const receipt = receiptFor(id, session.mine()[0]!.send);
  await hear(job(id, 'saved', { receipt: { ...receipt, fields: receipt.fields.map((f) => ({ ...f, shown: f.asked ?? f.shown })) } }));
  expect(await inMenu()).toBe(true);
  await user.keyboard('n');
  expect(heading()).toBeSeen();
  expect(empty()).toBe(true);
});

it('the screen saver comes only to an empty desk with an empty line, and a touch ends it', async () => {
  await import('../../src/look/desktop/Saver');
  const { hear, container } = await openPage();
  const other = '0b0b0b0b-42b8-4e89-b572-3596e1c9cede';
  const saver = () => container.querySelector('.saver');
  // Only these two. React keeps its own work on the others, and would never do it again.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const wait = () => act(async () => { vi.advanceTimersByTime(IDLE_MS + 100); await vi.dynamicImportSettled(); });
  try {
    fireEvent.pointerMove(window); // so the wait is one of the clock of this test
    await wait();
    expect(saver(), 'the windows are open').toBeNull();
    await hear(job(ID, 'waiting'));
    for (const close of container.querySelectorAll<HTMLElement>('.win-close')) fireEvent.click(close);
    expect(container.querySelectorAll('.win')).toHaveLength(0);
    await wait();
    expect(saver(), 'somebody waits').toBeNull();
    await hear(job(ID, 'refused'));
    expect(saver(), 'not at once').toBeNull();
    await wait();
    expect(saver()!.getAttribute('aria-hidden')).toBe('true');
    fireEvent.pointerMove(window);
    expect(saver()).toBeNull();
    await wait();
    expect(saver()).not.toBeNull();
    await hear(job(other, 'waiting'));
    expect(saver(), 'a new entry ends it too').toBeNull();
    // Less movement: it never comes.
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
    await hear(job(other, 'refused'));
    await wait();
    expect(saver()).toBeNull();
  } finally {
    // The page goes first, and then the clock runs out. A frame that waits on this clock would hold up every frame of the next tests.
    cleanup();
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
    vi.stubGlobal('matchMedia', undefined);
  }
});

it('the power is cut only after a question, and Esc leaves it on', async () => {
  const { line } = await openPage();
  const user = userEvent.setup();
  const ask = async () => { await user.click(screen.getByRole('button', { name: 'Desk' })); await user.click(screen.getByRole('menuitem', { name: 'Power' })); };
  await ask();
  expect(screen.getByRole('button', { name: 'Leave it on' })).toHaveKeyboard();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await ask();
  expect(line.cut).not.toHaveBeenCalled();
  await user.click(await ripe('Cut it'));
  expect(line.cut).toHaveBeenCalledTimes(1);
});

it('a slow start shows its real seconds and never a screen that is not there', async () => {
  const { container } = await openPage({ now: { askedAt: performance.now() - 17010 }, on: false });
  expect(screen.getAllByText('Starting the old computer')[0]).toBeSeen();
  expect(container.querySelectorAll('.wake-seconds i')).toHaveLength(17);
  expect(container.querySelectorAll('.wake li[data-done]')).toHaveLength(1);
});

it('the proof and the shop files come from the receipt, and before one they say that nothing is there', async () => {
  const { hear, line } = await openPage({ entries: [mine()] });
  const proof = () => screen.getByRole('region', { name: 'Proof' });
  const files = () => screen.getByRole('region', { name: 'Shop files' });
  expect(within(proof()).queryByRole('table')).toBeNull();
  expect(files()).toRead('No copies yet.');
  await hear(job(ID, 'typing'), job(ID, 'saved', { receipt: receiptFor(ID, mine().send) }));
  expect(within(proof()).getAllByRole('row')).toHaveLength(12);
  expect(within(proof()).getAllByRole('row', { name: /^Phone/ })[1]!).toRead('(0019)555-0101');
  expect(files()).toRead('23 +1');
  expect(line.restore).not.toHaveBeenCalled();
});

it('the keyboard stays with the program until somebody takes it', async () => {
  const { line, hear } = await openPage();
  const user = userEvent.setup();
  expect(document.querySelector('[data-old-keyboard]')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Take the keyboard' }));
  expect(line.takeKeyboard).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[data-old-keyboard]')).toBeNull();
  await hear({ t: 'keyboard', holder: 'person', mine: true, jobId: ID, lease: 3, until: new Date(Date.now() + 60000).toISOString() });
  await user.keyboard('ab{ArrowDown}{Enter}');
  expect(line.press.mock.calls.map(([key]) => key as object)).toEqual([{ text: 'a' }, { text: 'b' }, { key: 'Down' }, { key: 'Enter' }]);
  // Tab leaves the field, so nobody is locked in.
  await user.tab();
  expect(screen.getByRole('button', { name: 'Give it back' })).toHaveKeyboard();
  await user.keyboard('{Enter}');
  expect(line.giveKeyboard).toHaveBeenCalledTimes(1);
});

it('the line says 1994 is typing only when the driver types', async () => {
  const { hear } = await openPage({ entries: [mine({}, { kind: 'desk' })] });
  const win = () => screen.getByRole('region', { name: 'The line' });
  const other = '0b0b0b0b-42b8-4e89-b572-3596e1c9cede';
  await hear(job(ID, 'typing', { kind: 'desk' }));
  expect(win()).toRead('YoursYou have the keyboard');
  await hear(job(ID, 'saved', { kind: 'desk', receipt: { jobId: ID, place: 'cloud', kind: 'desk', rev: 2, device: 'phone', ms: 5, hidden: [], fields: [] } }), job(other, 'typing', { kind: 'desk' }));
  expect(win()).toRead('Another entrySomeone has the keyboard');
  await hear(job(other, 'typing', { kind: 'restore' }));
  expect(win()).toRead('Another entryChecking the file');
  await hear(job(other, 'typing', { kind: 'add' }));
  expect(win()).toRead('Another entry1994 is typing');
});

it('words such as F2=Save on the old screen become buttons', () => {
  expect(offered(['F2=Save  F10=Exit   ESC - Sai', ' <F1>-Espaco de Disco'])).toEqual([{ key: 'F2', words: 'Save' }, { key: 'F10', words: 'Exit' }, { key: 'Esc', words: 'Sai' }, { key: 'F1', words: 'Espaco de Disco' }]);
  expect(offered(['CIC.......: 111', 'CF2=3', 'Data: 30/12/26'])).toEqual([]);
});

it('on a phone every window is a full page with a Close button', async () => {
  size(390, 844);
  await openPage();
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Windows' }));
  await user.click(screen.getByRole('menuitem', { name: 'Shop files' }));
  expect(within(screen.getByRole('dialog', { name: 'Shop files' })).getByRole('button', { name: 'Close' })).toBeSeen();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('a small or low window gets the phone, a wide one the desk', () => {
  const sizes = [[1440, 900], [1100, 620], [1440, 600], [1024, 768], [1024, 1366], [820, 1180], [820, 900], [844, 390], [390, 844]] as const;
  expect(sizes.map(([w, h]) => layoutFor(w, h, false))).toEqual(['room', 'room', 'flat', 'flat', 'stack', 'stack', 'phone', 'phone', 'phone']);
  expect(sizes.map(([w, h]) => layoutFor(w, h, true))).toEqual(['flat', 'flat', 'flat', 'flat', 'flat', 'phone', 'phone', 'phone', 'phone']);
});

it('the cat answers a touch, and says no word to a screen reader', async () => {
  const { container, hear } = await openPage();
  await hear(oldScreen('main-menu'));
  await userEvent.click(screen.getByRole('button', { name: 'Shop cat' }));
  expect(container.querySelector('.purr')?.getAttribute('aria-hidden')).toBe('true');
});

it('no part of the product uses the workshop files', () => {
  const src = join(import.meta.dirname, '../../src');
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|tsx|css)$/.test(f));
  const product = files.filter((f) => !f.startsWith('draft'));
  expect(product.length).toBeGreaterThan(40);
  // draft.tsx is the workshop page. Words that wait for a reader are also called drafts, and those are fine.
  const uses = (list: string[]) => list.filter((f) => /['"][^'"\n]*\/(draft|draft-assets)\b[^'"\n]*['"]/.test(readFileSync(join(src, f), 'utf8')));
  expect(uses(files)).toContain('draft.tsx');
  expect(uses(product)).toEqual([]);
});
