import { act, cleanup, render, screen as page } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OldScreen, type OldScreenProps } from '../../src/look/crt/OldScreen.tsx';
import { Glass } from '../../src/look/crt/glass.ts';
import type { OldScreenView } from '../../src/look/crt/view.ts';
import { atlasFile, realScreen } from './spleen-files.ts';

// jsdom has no canvas and no WebGL2, which is also the poorest browser we must work in.
let calm = false;
let lettersLoad = true;
beforeEach(() => {
  calm = false;
  lettersLoad = true;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubGlobal('matchMedia', () => ({ matches: calm, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal('fetch', async (url: string) => {
    const [w, h] = /(\d+)x(\d+)\.png$/.exec(url)!.slice(1).map(Number) as [number, number];
    return lettersLoad ? new Response(atlasFile(w, h).slice().buffer) : new Response('', { status: 503 });
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Lets the letters load, which runs on real promises beside the fake clock. */
const loaded = async () => { for (let i = 0; i < 20; i++) await act(async () => { await new Promise((r) => setImmediate(r)); await vi.advanceTimersByTimeAsync(17); }); };
const show = async (p: Partial<OldScreenProps> = {}) => {
  let view: OldScreenView | null = null;
  const onView = (v: OldScreenView | null) => { view = v ?? view; };
  const make = (more: Partial<OldScreenProps>) => <OldScreen screen={realScreen('form-open')} label="The old program" lang="pt" onView={onView} {...p} {...more} />;
  const r = render(make({}));
  await loaded();
  return { view: view as unknown as OldScreenView, again: (more: Partial<OldScreenProps>) => r.rerender(make(more)) };
};
const host = () => page.getByRole('group', { name: 'The old program' });

describe('for people who hear the screen', () => {
  it('speaks once when the typing rests, not once per key', async () => {
    const { again } = await show();
    act(() => vi.advanceTimersByTime(1000));
    const said: string[] = [];
    const status = page.getByRole('status');
    new MutationObserver(() => said.push(status.textContent)).observe(status, { childList: true, characterData: true, subtree: true });
    for (let i = 1; i <= 13; i++) {
      again({ screen: realScreen(`name-key-${String(i).padStart(2, '0')}`) });
      act(() => vi.advanceTimersByTime(60));
    }
    await act(async () => undefined);
    expect(said).toEqual([]);
    await act(async () => { vi.advanceTimersByTime(800); });
    expect(status.textContent).toBe('Nome: SAMPLE, MARIA');
    expect(said).toHaveLength(1);
    expect(status.getAttribute('lang')).toBe('pt');
  });
  it('holds the whole screen as real text, left to right on every page', async () => {
    await show();
    act(() => vi.advanceTimersByTime(1000));
    const text = host().querySelector('pre')!;
    expect(text.textContent).toContain('Controle de Concessionaria');
    expect(text.dir).toBe('ltr');
  });
});

describe('size', () => {
  it('80 letters of 8 units by 25 rows of 16', async () => {
    await show();
    expect(host().style.width).toBe('640px');
    expect(host().style.height).toBe('400px');
  });
  it('the_portuguese_customer_screen_at_390: 44 whole columns, never a cut letter', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390 - 32);
    const { view } = await show({ follow: { rows: 13 }, box: { row: 9, col: 22, length: 35 } });
    expect(host().style.width).toBe('352px');
    expect(host().style.height).toBe('208px');
    expect(view.flat.width).toBe(44 * 8);
  });
  it('at rest it stays at the part it was told, and not where the cursor went', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390 - 32);
    // After the last letter the old program waits at the other side of the screen.
    const cursor = 72;
    const screen = { ...realScreen('question-correct'), cursor: [20, cursor] as [number, number] };
    const near = { row: 12, col: 22, length: 9 };
    const cursorSeen = async (follow: OldScreenProps['follow']) => {
      const { view } = await show({ screen, follow });
      act(() => vi.advanceTimersByTime(2000));
      const { col, cols } = view.shows;
      cleanup();
      return { cursor: cursor >= col && cursor < col + cols, near: near.col >= col && near.col + near.length <= col + cols };
    };
    expect(await cursorSeen({ rows: 12 })).toEqual({ cursor: true, near: false });
    expect(await cursorSeen({ rows: 12, near })).toMatchObject({ near: true });
  });
});

describe('draws only when something changed', () => {
  it('nothing at rest with reduced motion', async () => {
    calm = true;
    const still = await show();
    const before = still.view.cost.draws;
    act(() => vi.advanceTimersByTime(10_000));
    expect(before).toBeGreaterThan(0);
    // the same picture arrives again, as it does after a lost connection
    still.again({ screen: { ...realScreen('form-open'), frame: 99 } });
    act(() => vi.advanceTimersByTime(1000));
    expect(still.view.cost.draws).toBe(before);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('the cursor goes on and off about 1.9 times a second, one cell each time', async () => {
    const { view } = await show();
    const before = view.cost.draws;
    act(() => vi.advanceTimersByTime(10_000));
    expect((view.cost.draws - before) / 2 / 10).toBeCloseTo(1.9, 1);
    expect(view.cost.cells).toBe(1);
  });
  it('a typed letter costs two cells: the letter, where the cursor stood, and the new cursor', async () => {
    calm = true;
    const { view, again } = await show({ screen: realScreen('name-key-04') });
    again({ screen: realScreen('name-key-05') });
    act(() => vi.advanceTimersByTime(20));
    expect(view.cost.cells).toBe(2);
  });
});

describe('the glass', () => {
  it('is on where the browser can, and all of it is off with reduced motion, at the same size', async () => {
    const lens = { resize: vi.fn(), load: vi.fn(), draw: vi.fn(), finish: vi.fn(), end: vi.fn() };
    vi.spyOn(Glass, 'on').mockReturnValue(lens as unknown as Glass);
    await show({ glass: 'room', label: 'one' });
    const moving = page.getByRole('group', { name: 'one' });
    expect(moving.dataset.glass).toBe('room');
    expect(lens.draw).toHaveBeenCalled();
    lens.draw.mockClear();
    calm = true;
    await show({ glass: 'room', label: 'two' });
    const still = page.getByRole('group', { name: 'two' });
    expect(still.dataset.glass).toBe('off');
    expect([still.style.width, still.style.height]).toEqual([moving.style.width, moving.style.height]);
  });
});

describe('when something is missing', () => {
  it('no WebGL2: the bare letters are the picture', async () => {
    await show({ glass: 'room' });
    expect(host().dataset.glass).toBe('off');
    expect(host().dataset.letters).toBeUndefined();
  });
  it('the letters did not load: the real text is shown instead', async () => {
    lettersLoad = false;
    vi.stubGlobal('devicePixelRatio', 1.5); // a size no other test loaded
    await show();
    expect(host().dataset.letters).toBe('none');
  });
  it('an old picture is dimmed, and a cut tube is dark at once with reduced motion', async () => {
    calm = true;
    const { view, again } = await show({ glass: 'off' });
    expect(view.flat.style.filter).toBe('');
    again({ age: 12 });
    act(() => vi.advanceTimersByTime(20));
    expect(view.flat.style.filter).toMatch(/^brightness\(0\.6\d*\)/);
    again({ power: 'off' });
    act(() => vi.advanceTimersByTime(20));
    expect(view.flat.style.filter).toMatch(/^brightness\(0\)/);
    expect(view.light()).toEqual([0, 0, 0]);
  });
});
