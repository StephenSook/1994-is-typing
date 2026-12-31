import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Clockwork } from '../../src/look/room/motion.ts';
import { Room, type RoomOptions } from '../../src/look/room/room.ts';
import type { SceneStage } from '../../src/look/room/scene.ts';
import type { RoomEvent } from '../../src/look/room/state.ts';

/** Time that moves only when the test says so. */
class Time implements Clockwork {
  at = 0;
  private frames: (() => void)[] = [];
  private waits: { at: number; run: () => void }[] = [];
  now = () => this.at;
  ask = (run: () => void) => { this.frames.push(run); };
  wait = (ms: number, run: () => void) => {
    const w = { at: this.at + ms, run };
    this.waits.push(w);
    return () => { this.waits = this.waits.filter((x) => x !== w); };
  };
  /** Frames of 16 ms, as many as fit. */
  pass(ms: number): void {
    for (const end = this.at + ms; this.at < end;) {
      this.at += 16;
      const due = this.waits.filter((w) => w.at <= this.at);
      this.waits = this.waits.filter((w) => w.at > this.at);
      for (const w of due) w.run();
      const now = this.frames;
      this.frames = [];
      for (const run of now) run();
    }
  }
}

let time: Time;
let told: RoomEvent[];
let made: Room[];
const types = () => told.map((e) => e.type);

function fakeScene() {
  const seen: Record<string, number>[] = [];
  const scene: SceneStage & { seen: typeof seen } = {
    seen,
    draw: (d) => { seen.push({ lamp: d.lamp, light: d.light, view: d.view, drawer: d.drawer, note: d.note, eyes: d.eyes, papers: d.papers.filter((p) => p >= 1).length, key: Math.max(...d.keys), breath: d.breath, rocker: d.rocker }); },
    resize: vi.fn(), receipt: vi.fn(), pictures: vi.fn(), part: () => null, dispose: vi.fn(),
    stats: () => ({ triangles: 25_000, calls: 40, pictures: seen.length }),
  };
  return scene;
}

function room(options: Partial<RoomOptions> = {}, width = 1440, height = 900) {
  const root = document.createElement('div');
  root.className = 'backroom';
  document.body.append(root);
  Object.defineProperties(root, { clientWidth: { get: () => width }, clientHeight: { get: () => height } });
  const r = new Room({ root, clock: time, onEvent: (e) => { told.push(e); }, live: 'never', now: () => new Date(2026, 11, 30, 10, 8, 12), ...options });
  made.push(r);
  return { r, root };
}
const live = async (options: Partial<RoomOptions> = {}, width = 1440) => {
  const scene = fakeScene();
  const { r, root } = room({ live: 'now', open: () => Promise.resolve(scene), ...options }, width);
  await vi.waitFor(() => expect(r.stats().mode === 'live' || r.stats().why !== null).toBe(true));
  time.pass(100);
  return { r, root, scene };
};

beforeEach(() => {
  time = new Time();
  told = [];
  made = [];
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  for (const r of made) r.destroy();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('at rest', () => {
  it('draws nothing, for a whole minute', async () => {
    const { r, scene } = await live();
    const before = scene.seen.length;
    expect(before).toBeGreaterThan(0);
    time.pass(60_000);
    expect(scene.seen.length).toBe(before);
    expect(r.stats().draws).toBe(before);
  });

  it('draws again only while something moves, and then stops', async () => {
    const { r, scene } = await live();
    let before = scene.seen.length;
    r.set({ drawer: 'open' });
    time.pass(420 + 40);
    const moving = scene.seen.length - before;
    expect(moving).toBeGreaterThan(20);
    expect(moving).toBeLessThan(32);
    before = scene.seen.length;
    time.pass(10_000);
    expect(scene.seen.length).toBe(before);
    expect(scene.seen.at(-1)!.drawer).toBe(1);
  });

  it('draws nothing for the same state said again', async () => {
    const { r, scene } = await live({ state: { printed: ['1 x BREAD'], disks: [{ id: 'a', country: 'Brazil', year: '1994' }] } });
    const before = scene.seen.length;
    r.set({ ...r.state, printed: ['1 x BREAD'], disks: [{ id: 'a', country: 'Brazil', year: '1994' }] });
    time.pass(2000);
    expect(scene.seen.length).toBe(before);
  });

  it('stops after the cat has purred', async () => {
    const { r, scene } = await live();
    r.touchCat();
    time.pass(6000);
    expect(types()).toEqual(['cat-purrs', 'cat-stops']);
    expect(Math.max(...scene.seen.map((s) => s.breath!))).toBeGreaterThan(0.95);
    const before = scene.seen.length;
    time.pass(10_000);
    expect(scene.seen.length).toBe(before);
  });
});

describe('what the page tells the room', () => {
  it('cuts the power: light out, note down, cat awake, in that order', async () => {
    const { r, scene } = await live({ state: { light: 0.8 } });
    r.set({ cut: true });
    time.pass(120);
    expect(scene.seen.at(-1)).toMatchObject({ lamp: 0, light: 0, rocker: 0, eyes: 0 });
    time.pass(2000);
    expect(types()).toEqual(['cut', 'note-falls', 'cat-wakes']);
    expect(scene.seen.at(-1)).toMatchObject({ note: 1, eyes: 1 });
    r.set({ cut: false });
    time.pass(3000);
    expect(types().slice(3)).toEqual(['cut', 'cat-sleeps']);
    expect(scene.seen.at(-1)).toMatchObject({ lamp: 1, note: 0, eyes: 0, light: 0.8 });
  });

  it('drops one paper on the spike for one saved receipt', async () => {
    const { r, scene } = await live({ state: { papers: 2 } });
    r.set({ papers: 3 });
    expect(types()).toEqual([]);
    time.pass(400);
    expect(told).toEqual([{ type: 'paper-lands', count: 3 }]);
    expect(scene.seen.at(-1)!.papers).toBe(3);
  });

  it('presses the key of a typed letter once', async () => {
    const { r, scene } = await live();
    const before = scene.seen.length;
    r.press('é');
    time.pass(300);
    expect(told).toEqual([{ type: 'key', key: 'E' }]);
    expect(Math.max(...scene.seen.slice(before).map((s) => s.key!))).toBeGreaterThan(0.8);
    expect(scene.seen.at(-1)!.key).toBe(0);
  });

  it('shows the lights of the machine as they are, and blinks once for a disk read', () => {
    const { r, root } = room({ state: { power: 'starting' } });
    const light = (name: string) => root.querySelector<HTMLElement>(`[data-light="${name}"]`)!.dataset.on;
    expect(light('monitorLight')).toBe('wait');
    r.set({ power: 'on' });
    expect(light('monitorLight')).toBe('on');
    expect(light('diskLight')).toBeUndefined();
    const old = root.querySelector('[data-light="diskLight"]');
    r.read();
    expect(light('diskLight')).toBe('read');
    expect(root.querySelector('[data-light="diskLight"]')).not.toBe(old);      // a new element starts the blink again
    expect(root.querySelectorAll('[data-light="diskLight"]').length).toBe(1);
    r.set({ power: 'stopped' });
    expect(light('monitorLight')).toBeUndefined();
  });

  it('gives every place again in each frame of the move to the glass, and once for a new size', async () => {
    const places: number[] = [];
    const { r } = await live({ onPlaces: (at) => { places.push(at.glass.width); } });
    places.length = 0;
    r.set({ view: 'screen' });
    time.pass(700);
    expect(places.length).toBeGreaterThan(20);
    expect(places.at(-1)).toBeGreaterThan(places[0]!);
    expect(told.filter((e) => e.type === 'view')).toEqual([{ type: 'view', view: 'screen', done: false }, { type: 'view', view: 'screen', done: true }]);
    places.length = 0;
    r.resize(1920, 1080);
    expect(places.length).toBe(1);
  });
});

describe('with less movement asked for', () => {
  it('stays a flat picture, and every change is one picture', async () => {
    const open = vi.fn();
    const { r, root } = room({ live: 'now', reduced: true, open });
    time.pass(100);
    expect(open).not.toHaveBeenCalled();
    expect(root.dataset.mode).toBe('still');
    expect(r.stats().why).toMatch(/less movement/);
    for (const change of [{ view: 'screen' }, { view: 'desk' }, { night: true }, { cut: true }, { cut: false }, { papers: 2 }, { drawer: 'open' }] as const) {
      const before = r.stats().draws;
      r.set(change);
      time.pass(3000);
      expect(r.stats().draws - before, JSON.stringify(change)).toBe(1);
    }
    expect(types()).toContain('cat-wakes');
  });
});

describe('without 3D', () => {
  it('shows no night and no glow while 3D is still loading by day', () => {
    // 3D needs all pictures at once. The new ones came over the day at full strength until the first 3D picture.
    const { root } = room({ live: 'now' });
    const night = root.querySelector<HTMLElement>('.backroom-still[data-light="night"]')!;
    const glow = root.querySelector<HTMLElement>('.backroom-glow')!;
    expect([night.style.opacity, glow.style.opacity]).toEqual(['0', '0']);
  });

  it('keeps the picture when the browser has no WebGL, and says why', async () => {
    const { r, root } = room({ live: 'now', open: () => Promise.reject(new Error('Error creating WebGL context.')) });
    await vi.waitFor(() => expect(r.stats().why).toMatch(/WebGL/));
    expect(root.dataset.mode).toBe('still');
    expect(root.querySelector('canvas.backroom-live')).toBeNull();
    expect(root.querySelector('.backroom-still img')).not.toBeNull();
  });

  it('still shows night, light, papers and the cut', () => {
    const { r, root } = room();
    const opacity = (q: string) => Number(root.querySelector<HTMLElement>(q)?.style.opacity ?? -1);
    r.set({ night: true, light: 0.6, papers: 3 });
    time.pass(1500);
    expect(opacity('.backroom-still[data-light="night"]')).toBe(1);
    expect(opacity('.backroom-glow')).toBeCloseTo(0.6);
    expect(opacity('[data-bit="papers-night"]')).toBe(1);
    expect(root.querySelector('[data-bit="cat"]')).toBeNull();
    r.set({ cut: true });
    time.pass(1500);
    for (const bit of ['cat', 'note', 'rocker']) expect(opacity(`[data-bit="${bit}"]`), bit).toBe(1);
    expect(opacity('.backroom-glow')).toBe(0);
    r.set({ cut: false, night: false });
    time.pass(100);
    expect(opacity('[data-bit="cat-day"]')).toBe(1);          // still awake when the lamp is back
    time.pass(2900);
    expect(root.querySelector('[data-bit="cat-day"]')).toBeNull();
    for (const bit of ['cat', 'note', 'rocker']) expect(root.querySelector(`[data-bit="${bit}"]`), bit).toBeNull();
  });

  it('does not load 3D in a narrow window, and leaves it when the window gets narrow', async () => {
    const open = vi.fn();
    const small = room({ live: 'now', open }, 800);
    expect(open).not.toHaveBeenCalled();
    expect(small.r.stats().why).toMatch(/narrow/);
    const { r, scene, root } = await live();
    r.resize(900, 700);
    expect(scene.dispose).toHaveBeenCalledOnce();
    expect(root.dataset.mode).toBe('still');
  });

  it('has a named button with a place for everything a visitor can do', () => {
    const { r } = room({ state: { disks: [{ id: 'a', country: 'Brazil', year: '1994' }], program: 'a' } });
    const list = r.buttons();
    expect(list.map((b) => b.action)).toEqual(['sit-down', 'cat', 'night', 'disk:0', 'power', 'drawer', 'receipt', 'papers', 'bell', 'clock']);
    for (const b of list) {
      expect(b.name.length).toBeGreaterThan(3);
      expect(b.box.width).toBeGreaterThan(20);
      expect(b.inView, b.name).toBe(true);
    }
    expect(list.find((b) => b.action === 'night')!.pressed).toBe(true);
    r.ring();
    r.touchCat();
    expect(types()).toEqual(['bell', 'cat-purrs']);
  });
});
