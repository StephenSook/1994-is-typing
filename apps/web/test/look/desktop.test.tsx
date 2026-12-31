import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import './see';
import { cropFor, Desk, type DeskProps } from '../../src/desk/Desk';
import { placeRoom } from '../../src/desk/place';
import { layoutFor } from '../../src/desk/useSize';
import sheet from '../../src/draft-assets/room.json';
import { sampleReceipt } from '../../src/draft-assets/player';
import { sampleForm, samplePictures } from '../../src/draft-assets/sample';
import { PICTURES, rowsOf, type PictureName } from '../../src/look/desktop/pixels';
import { THEMES } from '../../src/look/desktop/themes';
import { keepIn, reduce, tidy, WINDOW_IDS, WINDOWS } from '../../src/look/desktop/windows';

const phoneCss = readFileSync(join(import.meta.dirname, '../../src/phone/view/phone.css'), 'utf8');
const picture = samplePictures.find((p) => p.name === 'name-key-10')!.picture;
const art = { sheet, day: { plate: 'a', keys: 'b' }, night: { plate: 'c', keys: 'd' }, cat: { asleep: 'e', awake: 'f' }, note: 'g' };
const props = (more: Partial<DeskProps> = {}): DeskProps => ({
  art, view: 'close', onView: vi.fn(), theme: 'shop', onTheme: vi.fn(), night: false, onNight: vi.fn(), sound: false, onSound: vi.fn(), phone: <input aria-label="A field" />,
  picture, blank: picture, machine: { power: 'on', steps: [], practice: false }, programName: 'SCCV', form: sampleForm, jobs: [], copies: [sampleReceipt], receipt: sampleReceipt, ...more,
});
const size = (width: number, height: number) => act(() => { Object.assign(window, { innerWidth: width, innerHeight: height }); window.dispatchEvent(new Event('resize')); });
beforeEach(() => size(1440, 900));

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number]; return (x + 0.05) / (y + 0.05); };

it('every theme can be read', () => {
  expect(contrast('#ffffff', '#777777')).toBeCloseTo(4.48, 1);
  expect(THEMES.length).toBeGreaterThanOrEqual(4);
  for (const t of THEMES) {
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
  render(<Desk {...props()} />);
  const user = userEvent.setup();
  for (const [i, id] of WINDOW_IDS.entries()) {
    const { title } = WINDOWS[id];
    screen.getByRole('button', { name: 'Windows' }).focus();
    await user.keyboard('{ArrowDown}');
    for (let n = 0; n < i; n++) await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: title })).toHaveKeyboard();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: title })).toHaveKeyboard();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: title })).toBeNull();
    expect(document.activeElement?.getAttribute('data-icon')).toBe(id);
  }
});

it('a window moves with the arrow keys and with the pointer', () => {
  render(<Desk {...props()} />);
  const win = screen.getByRole('region', { name: 'The line' });
  const before = win.style.transform;
  const title = within(win).getByRole('button', { name: /Move The line/ });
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

it('only the front window has stripes, and a touch brings a window to the front', () => {
  const { container } = render(<Desk {...props()} />);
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

it('the quote for a rewrite always comes back', () => {
  vi.useFakeTimers();
  try {
    render(<Desk {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Trash' }));
    const name = 'Rewrite in the cloud, quote 2009.doc';
    for (let i = 0; i < 3; i++) {
      fireEvent.click(screen.getByRole('button', { name: 'Empty the trash' }));
      expect(screen.queryByText(name)).toBeNull();
      act(() => { vi.advanceTimersByTime(1500); });
      expect(screen.getByText(name)).toBeSeen();
    }
  } finally { vi.useRealTimers(); }
});

it('letter keys sleep while a field is in use, and can be switched off', async () => {
  const onView = vi.fn();
  render(<Desk {...props({ onView })} />);
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('A field'), 'zz');
  expect(onView).not.toHaveBeenCalled();
  act(() => (document.activeElement as HTMLElement).blur());
  await user.keyboard('z');
  expect(onView).toHaveBeenCalledWith('room');
  await user.click(screen.getByRole('button', { name: 'Desk' }));
  await user.click(screen.getByRole('menuitemcheckbox', { name: 'Letter keys' }));
  act(() => (document.activeElement as HTMLElement).blur());
  await user.keyboard('z');
  expect(onView).toHaveBeenCalledTimes(1);
});

it('the power is cut only after a question, and Esc leaves it on', async () => {
  const onCutPower = vi.fn();
  render(<Desk {...props({ view: 'room', onCutPower })} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Power' }));
  expect(screen.getByRole('button', { name: 'Leave it on' })).toHaveKeyboard();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Power' }));
  expect(onCutPower).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Cut it' }));
  expect(onCutPower).toHaveBeenCalledTimes(1);
});

it('a slow start shows its real seconds and never the old screen', () => {
  const { container } = render(<Desk {...props({ picture: undefined, machine: { power: 'starting', practice: false, startingFor: 17400, steps: [{ key: 'asked', done: true }, { key: 'power', done: false }] } })} />);
  expect(screen.getByText('Starting the old computer')).toBeSeen();
  expect(container.querySelectorAll('.wake-seconds i')).toHaveLength(17);
  expect(container.querySelectorAll('.wake li[data-done]')).toHaveLength(1);
  expect(container.querySelector('.program-glass canvas')).toBeNull();
});

it('on a phone every window is a full page with a Close button', async () => {
  size(390, 844);
  render(<Desk {...props()} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Windows' }));
  await user.click(screen.getByRole('menuitem', { name: 'Shop files' }));
  expect(within(screen.getByRole('dialog', { name: 'Shop files' })).getByRole('button', { name: 'Close' })).toHaveKeyboard();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('both screens are whole in the room at every size that has a room', () => {
  for (const [width, height] of [[1240, 700], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440]] as const) {
    expect(layoutFor(width, height)).toBe('room');
    const at = placeRoom(sheet, width, height);
    const [gx, gy, , gb] = sheet.glass as [number, number, number, number];
    expect(at.left + gx, `${width} glass left`).toBeGreaterThanOrEqual(0);
    expect(at.top + gy).toBeGreaterThanOrEqual(0);
    expect((at.top + gb) * at.scale).toBeLessThanOrEqual(height);
    expect((at.phone.left + at.phone.width) * at.scale).toBeLessThanOrEqual(width);
    expect((at.phone.top + at.phone.height) * at.scale).toBeLessThanOrEqual(height);
    // the picture reaches every edge
    expect(at.left).toBeLessThanOrEqual(0);
    expect((at.left + sheet.plate[0]!) * at.scale).toBeGreaterThanOrEqual(width - 1);
    expect((at.top + sheet.plate[1]!) * at.scale).toBeGreaterThanOrEqual(height - 1);
  }
  expect([layoutFor(1024, 768), layoutFor(820, 1180), layoutFor(390, 844)]).toEqual(['flat', 'phone', 'phone']);
});

it('the strip on a phone always holds the start of the box', () => {
  for (const f of sampleForm.fields) {
    const crop = cropFor(f.box.at, 48, 12);
    expect(f.box.at[0]).toBeGreaterThanOrEqual(crop.row);
    expect(f.box.at[0]).toBeLessThan(crop.row + crop.rows);
    expect(f.box.at[1]).toBeGreaterThanOrEqual(crop.col);
    expect(crop.col + crop.cols).toBeLessThanOrEqual(80);
  }
});

it('the cat answers a touch, and says no word to a screen reader', async () => {
  const { container } = render(<Desk {...props({ view: 'room' })} />);
  await userEvent.click(container.querySelector<HTMLElement>('.room-cat')!);
  expect(container.querySelector('.purr')?.getAttribute('aria-hidden')).toBe('true');
});

it('no part of the product uses the workshop files', () => {
  const src = join(import.meta.dirname, '../../src');
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|tsx|css)$/.test(f));
  const product = files.filter((f) => !f.startsWith('draft'));
  expect(product.length).toBeGreaterThan(40);
  const uses = (list: string[]) => list.filter((f) => /draft-assets|\/draft['.]/.test(readFileSync(join(src, f), 'utf8')));
  expect(uses(files)).toContain('draft.tsx');
  expect(uses(product)).toEqual([]);
});
