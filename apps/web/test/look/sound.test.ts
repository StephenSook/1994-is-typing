import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Engine, loudness } from '../../src/look/sound/engine.ts';
import { Sounds } from '../../src/look/sound/index.ts';
import { RECIPES, type Bench, type SoundName } from '../../src/look/sound/recipes.ts';
import { FakeAudio } from './fake-audio.ts';

const NAMES = Object.keys(RECIPES) as SoundName[];
let hidden = false;
const made: Sounds[] = [];

beforeEach(() => {
  FakeAudio.made = [];
  FakeAudio.allowed = true;
  hidden = false;
  localStorage.clear();
  vi.stubGlobal('AudioContext', FakeAudio);
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
});
afterEach(() => { made.splice(0).forEach((s) => s.end()); vi.unstubAllGlobals(); vi.useRealTimers(); });

const settled = () => new Promise((r) => { setTimeout(r, 0); });
const tap = async () => { window.dispatchEvent(new Event('pointerup')); await settled(); };
const page = (phone = false, load = async () => ({ Engine })) => { const s = new Sounds({ phone, load }); made.push(s); return s; };
const audio = () => FakeAudio.made[0]!;
/** when each different sound began */
const starts = (a: FakeAudio) => [...new Set(a.played.map((p) => p.from))].sort((x, y) => x - y);
const engine = () => { const a = new FakeAudio(); a.state = 'running'; const e = new Engine(a as unknown as BaseAudioContext); e.level(7); return { a, e }; };

describe('before a tap', () => {
  it('there is no audio at all, and nothing asked for then is played later', async () => {
    const s = page();
    s.machine(false);
    s.play('saved');
    s.typed([65, 66]);
    await settled();
    expect(FakeAudio.made).toHaveLength(0);
    await tap();
    expect(audio().state).toBe('running');
    expect(audio().played).toHaveLength(0);
    s.play('saved');
    expect(audio().played.length).toBeGreaterThan(0);
  });
  it('the sound of the very first tap is heard, but not when its code comes late', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    for (const [wait, heard] of [[50, true], [900, false]] as const) {
      FakeAudio.made = [];
      let give = () => {};
      const s = page(false, () => new Promise((r) => { give = () => r({ Engine }); }));
      await tap();
      s.play('bell');
      vi.advanceTimersByTime(wait);
      give();
      await settled();
      expect(audio().played.length > 0).toBe(heard);
      s.end();
    }
  });
  it('is heard too when the code is there but the audio still wakes up, as in Safari and Firefox', async () => {
    let wake = () => {};
    FakeAudio.allowed = false;
    const s = page();
    await tap();
    const a = audio();
    a.resume.mockImplementation(() => new Promise<void>((r) => { wake = () => { a.state = 'running'; r(); }; }));
    await tap();
    s.play('bell');
    expect(a.played).toHaveLength(0);
    wake();
    await settled();
    expect(a.played.length).toBeGreaterThan(0);
  });
  it('a browser that refuses sound is asked again at the next tap', async () => {
    FakeAudio.allowed = false;
    const s = page();
    await tap();
    s.play('saved');
    expect(audio().played).toHaveLength(0);
    FakeAudio.allowed = true;
    await tap();
    s.play('switch-on');
    expect(audio().played.length).toBeGreaterThan(0);
    expect(FakeAudio.made).toHaveLength(1);
  });
});

describe('mute and level', () => {
  it('a phone starts muted and does not even load the code; a desk starts at 3', async () => {
    const load = vi.fn(async () => ({ Engine }));
    const phone = page(true, load);
    expect(phone.now()).toEqual({ level: 3, muted: true });
    await tap();
    phone.play('key');
    expect(load).not.toHaveBeenCalled();
    expect(FakeAudio.made).toHaveLength(0);
    expect(page().now()).toEqual({ level: 3, muted: false });
  });
  it('mute works at once, also on a sound that is playing, and nothing comes back after it', async () => {
    const s = page();
    await tap();
    s.play('purr');
    const a = audio();
    const master = a.gains[0]!.gain;
    a.currentTime = 1;
    s.mute(true);
    expect(master.calls.at(-1)).toEqual(['setTargetAtTime', 0, 1]);
    const before = a.played.length;
    for (const n of NAMES) s.play(n);
    s.typed([65]);
    expect(a.played).toHaveLength(before);
    // the voice itself is closed too, so that unmuting does not bring back the end of the purr
    expect(a.gains.filter((g) => g !== a.gains[0] && g.gain.calls.some(([n, v, at]) => n === 'setTargetAtTime' && v === 0 && at === 1)).length).toBeGreaterThan(0);
  });
  it('mute while the code is still coming holds', async () => {
    let give = () => {};
    const s = page(false, () => new Promise((r) => { give = () => r({ Engine }); }));
    await tap();
    s.play('bell');
    s.mute(true);
    give();
    await settled();
    expect(audio().played).toHaveLength(0);
    expect(audio().gains[0]!.gain.calls.at(-1)![1]).toBe(0);
  });
  it('the level follows its curve and is remembered', () => {
    expect([0, 3, 7, 9, -2].map((l) => Number(loudness(l).toFixed(3)))).toEqual([0, 0.258, 1, 1, 0]);
    const s = page();
    const heard = vi.fn();
    s.subscribe(heard);
    s.setLevel(5);
    s.mute(true);
    expect(heard).toHaveBeenCalledTimes(2);
    expect(page().now()).toEqual({ level: 5, muted: true });
  });
  it('a broken memory is no reason to fail', () => {
    localStorage.setItem('1994-sound', '{"level":99,"muted":"yes"}');
    expect(page().now()).toEqual({ level: 3, muted: false });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    const s = page();
    s.setLevel(4);
    expect(s.now().level).toBe(4);
  });
  it('a hidden page is silent, and what happened there is not played on return', async () => {
    const s = page();
    await tap();
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await settled();
    expect(audio().state).toBe('suspended');
    s.play('saved');
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await settled();
    expect(audio().state).toBe('running');
    expect(audio().played).toHaveLength(0);
  });
});

describe('the clicks of the keys', () => {
  const clicks = (a: FakeAudio) => a.played.filter((p) => p.kind === 'wave').map((p) => p.from);
  it('one for each letter, never more than 24 a second, and none that comes late', () => {
    const { a, e } = engine();
    e.typed([65, 66, 67]);
    expect(clicks(a)).toHaveLength(3);
    e.typed(Array<number>(40).fill(65));
    const all = clicks(a);
    all.slice(1).forEach((t, i) => expect(t - all[i]!).toBeGreaterThanOrEqual(1 / 24 - 1e-9));
    expect(Math.max(...all)).toBeLessThanOrEqual(0.35);
  });
  it('no two are the same, and a space is a lower sound', () => {
    const { a, e } = engine();
    e.typed([65, 66, 67, 68, 32]);
    const pitch = a.played.filter((p) => p.kind === 'wave').map((p) => p.hz.calls[0]![1]);
    expect(new Set(pitch).size).toBe(5);
    expect(pitch[4]).toBeLessThan(Math.min(...pitch.slice(0, 4)));
  });
});

describe('many at once', () => {
  /** gains that were closed at this moment */
  const closed = (a: FakeAudio, at: number) => a.gains.filter((g) => g.gain.calls.some(([n, v, t]) => n === 'setTargetAtTime' && v === 0 && t === at)).length;
  it('eight at most: the oldest key click goes first, and a click never pushes out another sound', () => {
    const { a, e } = engine();
    a.currentTime = 1;
    e.play('key');
    for (let i = 0; i < 7; i++) e.play('saved');
    expect(closed(a, 1)).toBe(0);
    e.play('saved');
    expect(closed(a, 1)).toBe(1);
    const before = a.played.length;
    e.play('key');
    expect(a.played).toHaveLength(before);
    e.play('refused');
    expect(closed(a, 1)).toBe(2);
  });
  it('a cat purrs once at a time, and stops when the power is cut', () => {
    const { a, e } = engine();
    e.play('purr');
    const n = a.played.length;
    e.play('purr');
    expect(a.played).toHaveLength(n);
    a.currentTime = 1;
    e.play('power-cut');
    expect(closed(a, 1)).toBe(1);
  });
});

describe('the hum', () => {
  it('fades after 8 quiet seconds, comes back with the next sound, and ends with the power', () => {
    const { a, e } = engine();
    e.machine(true);
    const hum = a.gains.find((g) => g.gain.calls.some(([, v, t]) => v === 0 && t === 8))!.gain;
    a.currentTime = 20;
    e.play('key');
    expect(hum.calls.slice(-2)).toEqual([['setTargetAtTime', 1, 20], ['setTargetAtTime', 0, 28]]);
    a.currentTime = 21;
    e.play('power-cut');
    expect(hum.calls.at(-1)).toEqual(['setTargetAtTime', 0, 21]);
    a.currentTime = 22;
    e.play('key');
    expect(hum.calls.at(-1)).toEqual(['setTargetAtTime', 0, 21]);
    e.play('power-back');
    expect(hum.calls.at(-1)).toEqual(['setTargetAtTime', 0, 30]);
  });
});

describe('each recipe', () => {
  it.each(NAMES)('%s starts at its moment, ends when it says, and leaves nothing running', (name) => {
    for (const r of [0, 0.5, 0.999]) {
      const a = new FakeAudio();
      const bench = { ctx: a, out: {}, noise: {}, rnd: () => r } as unknown as Bench;
      const long = RECIPES[name](bench, 2);
      expect(starts(a)[0]).toBe(2);
      for (const p of a.played) {
        expect(p.to).toBeGreaterThan(p.from);
        expect(p.to).toBeLessThanOrEqual(2 + long + 0.03);
      }
      expect(long).toBeLessThan(5);
    }
  });
});
