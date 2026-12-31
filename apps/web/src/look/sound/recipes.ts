// Every sound of the room, made from tones and noise. No audio files.
// The loudness of each was set by measuring it (A-weighted, 1/8 second), so that typing is heard beside the bell.
// A recipe gets a moment (in seconds on the audio clock) and returns how long it lasts.

export interface Bench {
  ctx: BaseAudioContext;
  out: AudioNode;
  noise: AudioBuffer;
  /** 0 to 1, so that no two clicks are the same */
  rnd: () => number;
}

export type SoundName =
  | 'key' | 'space' | 'disk' | 'saved' | 'refused' | 'print' | 'slip'
  | 'power-cut' | 'power-back' | 'switch-on' | 'switch-off' | 'drawer-open' | 'drawer-close' | 'bell' | 'purr';

interface Shape {
  /** how long, in milliseconds, and how loud */
  ms: number;
  gain: number;
  hz: number;
  /** the pitch slides to this one */
  to?: number;
  /** milliseconds until it is at its loudest */
  rise?: number;
  /** keeps its loudness for this part of the time before it fades */
  hold?: number;
  /** the loudness trembles this many times a second, by this part */
  shake?: [hz: number, depth: number];
}

/** From silence up, then away. A real end at silence, or every sound would finish with a tick. */
function envelope(b: Bench, at: number, s: Shape, from: AudioNode): void {
  const g = b.ctx.createGain();
  const [end, top] = [at + s.ms / 1000, at + (s.rise ?? 1) / 1000];
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(s.gain, top);
  if (s.hold) g.gain.setValueAtTime(s.gain, Math.max(top, at + (s.ms * s.hold) / 1000));
  g.gain.exponentialRampToValueAtTime(s.gain * 0.001, end);
  g.connect(b.out);
  if (!s.shake) return void from.connect(g);
  const [wave, depth, tremble] = [b.ctx.createOscillator(), b.ctx.createGain(), b.ctx.createGain()];
  wave.frequency.value = s.shake[0];
  depth.gain.value = s.shake[1] / 2;
  tremble.gain.value = 1 - s.shake[1] / 2;
  wave.connect(depth).connect(tremble.gain);
  run(wave, at, end);
  from.connect(tremble).connect(g);
}

function run(source: AudioScheduledSourceNode, at: number, end: number): void {
  source.start(at);
  source.stop(end + 0.005);
}

function filter(b: Bench, at: number, type: BiquadFilterType, hz: number, q = 0.7, to = hz, ms = 0): BiquadFilterNode {
  const f = b.ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(hz, at);
  if (to !== hz) f.frequency.exponentialRampToValueAtTime(to, at + ms / 1000);
  return f;
}

/** Noise through one filter: clicks, paper, wood. hz is the middle of the filter. */
function hiss(b: Bench, at: number, s: Shape & { q?: number; type?: BiquadFilterType }): void {
  const source = b.ctx.createBufferSource();
  source.buffer = b.noise;
  source.loop = true;
  source.loopStart = b.rnd() * 0.5; // another piece of the noise each time
  envelope(b, at, s, source.connect(filter(b, at, s.type ?? 'bandpass', s.hz, s.q, s.to, s.ms)));
  run(source, at, at + s.ms / 1000);
}

/** One wave, sometimes through a filter that keeps the low part. */
function tone(b: Bench, at: number, wave: OscillatorType, s: Shape, through?: BiquadFilterNode): void {
  const o = b.ctx.createOscillator();
  o.type = wave;
  o.frequency.setValueAtTime(s.hz, at);
  if (s.to) o.frequency.exponentialRampToValueAtTime(s.to, at + s.ms / 1000);
  envelope(b, at, s, through ? o.connect(through) : o);
  run(o, at, at + s.ms / 1000);
}

/** 1, a little more or a little less: near(b, .08) is .92 to 1.08 */
const near = (b: Bench, by: number) => 1 + (b.rnd() * 2 - 1) * by;

function key(b: Bench, at: number): number {
  const [p, v] = [near(b, 0.08), near(b, 0.2)];
  hiss(b, at, { ms: 14, gain: 0.42 * v, hz: 3100 * p, q: 1.6 });
  tone(b, at, 'triangle', { ms: 22, gain: 0.24 * v, hz: 190 * p, to: 120 * p });
  hiss(b, at + 0.038 * near(b, 0.15), { ms: 6, gain: 0.14 * v, hz: 4600 * p, q: 2 }); // the key comes back up
  return 0.06;
}

function space(b: Bench, at: number): number {
  const p = near(b, 0.05);
  hiss(b, at, { ms: 16, gain: 0.38, hz: 1700 * p, q: 1.6 });
  tone(b, at, 'triangle', { ms: 40, gain: 0.32, hz: 130 * p, to: 80 * p });
  hiss(b, at + 0.052, { ms: 8, gain: 0.13, hz: 2900 * p, q: 2 });
  return 0.07;
}

/** The arm of the disk knocks from track to track. */
function disk(b: Bench, at: number): number {
  let t = at;
  for (let knocks = 3 + Math.floor(b.rnd() * 5); knocks > 0; knocks--) {
    tone(b, t, 'square', { ms: 18, gain: 0.34, hz: 95 * near(b, 0.06) }, filter(b, t, 'bandpass', 700, 3));
    hiss(b, t, { ms: 10, gain: 0.18, hz: 1500, q: 2 });
    t += 0.045 + b.rnd() * 0.05;
  }
  const ms = (t - at) * 1000 + 120;
  tone(b, at, 'sawtooth', { ms, gain: 0.02, hz: 58, rise: 30, hold: 0.7 }, filter(b, at, 'lowpass', 180));
  return ms / 1000;
}

function saved(b: Bench, at: number): number {
  const p = near(b, 0.005);
  for (const [hz, gain, ms] of [[1318, 0.09, 900], [2637, 0.036, 500], [3955, 0.015, 250]] as const) tone(b, at, 'sine', { ms, gain, hz: hz * p, rise: 3 });
  hiss(b, at, { ms: 4, gain: 0.04, hz: 6000 });
  return 0.9;
}

function refused(b: Bench, at: number): number {
  for (const [hz, t] of [[294, at], [220, at + 0.15]] as const) tone(b, t, 'triangle', { ms: 90, gain: 0.1, hz, rise: 4, hold: 0.6 }, filter(b, t, 'lowpass', 1500));
  return 0.24;
}

/** One line of the receipt: the head goes across, then the paper moves up. */
function print(b: Bench, at: number): number {
  const p = near(b, 0.04);
  tone(b, at, 'sawtooth', { ms: 55, gain: 0.13, hz: 210 * p, hold: 0.8, shake: [48, 0.8] }, filter(b, at, 'bandpass', 1900 * p, 2));
  hiss(b, at + 0.06, { ms: 25, gain: 0.1, hz: 900 * p });
  return 0.09;
}

function slip(b: Bench, at: number): number {
  const p = near(b, 0.1);
  hiss(b, at, { ms: 60, gain: 0.05, hz: 2400 * p, type: 'highpass', rise: 18 });
  hiss(b, at + 0.055, { ms: 65, gain: 0.035, hz: 2400 * p, type: 'highpass', rise: 22 });
  tone(b, at + 0.11, 'sine', { ms: 20, gain: 0.06, hz: 220 * p });
  return 0.14;
}

/** The switch of the power strip, then everything that turned runs down. */
function powerCut(b: Bench, at: number): number {
  hiss(b, at, { ms: 10, gain: 0.3, hz: 2200, q: 1 });
  tone(b, at, 'triangle', { ms: 26, gain: 0.12, hz: 210, to: 90 }); // the relay lets go
  tone(b, at + 0.01, 'sawtooth', { ms: 450, gain: 0.14, hz: 120, to: 28, hold: 0.25 }, filter(b, at + 0.01, 'lowpass', 900, 0.7, 120, 450));
  return 0.47;
}

function powerBack(b: Bench, at: number): number {
  flip(b, at, 2700);
  tone(b, at + 0.02, 'sine', { ms: 900, gain: 0.03, hz: 60, rise: 250, hold: 0.5 });
  tone(b, at + 0.02, 'triangle', { ms: 420, gain: 0.015, hz: 380, to: 1900, rise: 60, hold: 0.7 });
  tone(b, at + 0.62, 'square', { ms: 110, gain: 0.06, hz: 1000, rise: 2, hold: 0.9 }, filter(b, at + 0.62, 'lowpass', 2400));
  return 0.93;
}

function flip(b: Bench, at: number, hz: number): number {
  const p = near(b, 0.03);
  hiss(b, at, { ms: 9, gain: 0.4, hz: hz * p, q: 1.2 });
  tone(b, at, 'triangle', { ms: 28, gain: 0.15, hz: 340 * p, to: 170 * p });
  return 0.03;
}

function drawer(b: Bench, at: number, open: boolean): number {
  const ms = 380 * near(b, 0.06);
  const [from, to, thud] = open ? [420, 780, at + ms / 1000 - 0.03] : [780, 420, at + ms / 1000 - 0.02];
  hiss(b, at, { ms, gain: 0.1, hz: from, to, q: 0.8, rise: 60, hold: 0.7, shake: [23, 0.4] });
  tone(b, thud, 'sine', { ms: 90, gain: open ? 0.18 : 0.22, hz: 95, to: 55 });
  hiss(b, thud, { ms: 14, gain: 0.05, hz: 600 });
  return ms / 1000 + 0.09;
}

/** A counter bell. Two notes that almost agree make it shiver, as a real cup of metal does. */
function bell(b: Bench, at: number): number {
  const p = near(b, 0.003);
  for (const [hz, gain, ms] of [[2093, 0.06, 1700], [2099, 0.033, 1500], [5190, 0.02, 600], [8900, 0.008, 200]] as const) tone(b, at, 'sine', { ms, gain, hz: hz * p, rise: 1 });
  hiss(b, at, { ms: 5, gain: 0.07, hz: 5200 });
  return 1.7;
}

/** Two breaths of a cat. The rattle is about 25 beats a second, a little slower on the way in. */
function purr(b: Bench, at: number): number {
  let t = at;
  for (const [ms, beat, loud] of [[1250, 26, 1], [950, 23, 0.65], [1300, 25.5, 0.9], [900, 22.5, 0.5]] as const) {
    const [hz, gain] = [beat * near(b, 0.03), 0.42 * loud];
    const soft = { ms, rise: ms * 0.25, hold: 0.6 };
    hiss(b, t, { ...soft, gain, hz: 200, type: 'lowpass', shake: [hz, 0.95] });
    hiss(b, t, { ...soft, gain: gain * 0.4, hz: 650, type: 'lowpass', shake: [hz, 0.95] }); // small speakers cannot do the low part
    t += (ms * 0.93) / 1000;
  }
  return t - at + 0.1;
}

export const RECIPES: Record<SoundName, (b: Bench, at: number) => number> = {
  key, space, disk, saved, refused, print, slip, bell, purr,
  'power-cut': powerCut,
  'power-back': powerBack,
  'switch-on': (b, at) => flip(b, at, 2700),
  'switch-off': (b, at) => flip(b, at, 2100),
  'drawer-open': (b, at) => drawer(b, at, true),
  'drawer-close': (b, at) => drawer(b, at, false),
};
