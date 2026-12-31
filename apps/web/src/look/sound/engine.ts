// Plays the recipes: how loud, how many at once, and the hum of the machine. Loaded with the first tap, not before.
import { RECIPES, type Bench, type SoundName } from './recipes.ts';

const MOST = 8;
const KEY_GAP = 1 / 24;
/** Clicks further behind the letters than this are left out: a late click is worse than none. */
const KEY_LATE = 0.35;
const QUIET_S = 8;
/** The browser's limiter makes everything 6.6 dB louder (its rule: a fixed lift from threshold and ratio). This takes it back. */
const UNDO_LIFT = 0.47;

interface Voice { name: SoundName; from: number; end: number; gain: GainNode }
const isKey = (v: Voice) => v.name === 'key' || v.name === 'space';

export const loudness = (level: number) => (Math.min(7, Math.max(0, level)) / 7) ** 1.6;

export class Engine {
  private readonly bus: GainNode;
  private readonly noise: AudioBuffer;
  private voices: Voice[] = [];
  private nextKey = 0;
  private hum: GainNode | null = null;
  private on = false;

  constructor(private readonly ctx: BaseAudioContext, private readonly rnd: () => number = Math.random) {
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 12;
    limiter.knee.value = 0;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.08;
    const last = ctx.createGain();
    last.gain.value = UNDO_LIFT;
    this.bus.connect(limiter).connect(last).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = rnd() * 2 - 1;
  }

  /** 0 is silence at once. Anything still sounding is thrown away, so nothing comes back later. */
  level(level: number): void {
    const now = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setTargetAtTime(loudness(level), now, 0.003);
    if (level <= 0) this.silence();
  }

  play(name: SoundName, at = this.ctx.currentTime): void {
    this.voices = this.voices.filter((v) => v.end > this.ctx.currentTime);
    const busy = this.voices.filter((v) => v.from <= at && v.end > at);
    if ((name === 'purr' || name === 'disk') && busy.some((v) => v.name === name)) return;
    if (busy.length >= MOST) {
      const oldest = busy.find(isKey) ?? (name === 'key' || name === 'space' ? null : busy[0]);
      if (!oldest) return; // a key click never pushes out another sound
      this.drop(oldest);
    }
    const gain = this.ctx.createGain();
    const pan = name === 'key' ? this.ctx.createStereoPanner?.() : undefined;
    if (pan) {
      pan.pan.value = (this.rnd() * 2 - 1) * 0.15;
      gain.connect(pan).connect(this.bus);
    } else gain.connect(this.bus);
    const bench: Bench = { ctx: this.ctx, out: gain, noise: this.noise, rnd: this.rnd };
    const voice = { name, from: at, end: at + RECIPES[name](bench, at), gain };
    this.voices.push(voice);
    if (name === 'power-cut') {
      for (const v of this.voices) if (v.name === 'purr' || v.name === 'disk') this.drop(v); // the cat is awake now
      this.machine(false);
    } else if (name === 'power-back') this.machine(true);
    else this.wakeHum(at);
  }

  /** One click for each letter that the old screen really showed, 24 a second at most. */
  typed(letters: readonly number[]): void {
    for (const letter of letters) {
      const now = this.ctx.currentTime;
      const at = Math.max(now, this.nextKey);
      if (at - now > KEY_LATE) return;
      this.nextKey = at + KEY_GAP;
      this.play(letter === 0x20 || letter === 0 ? 'space' : 'key', at);
    }
  }

  /** The hum of the machine. It fades after 8 quiet seconds and comes back with the next sound. */
  machine(on: boolean): void {
    const now = this.ctx.currentTime;
    this.on = on;
    if (on) this.wakeHum(now);
    else if (this.hum) {
      this.hum.gain.cancelScheduledValues(now);
      this.hum.gain.setTargetAtTime(0, now, 0.12);
    }
  }

  silence(): void {
    for (const v of this.voices) this.drop(v);
    this.voices = [];
    this.nextKey = 0;
  }

  private drop(v: Voice): void {
    const now = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, 0.003);
    v.end = now;
  }

  private wakeHum(at: number): void {
    if (!this.on) return;
    this.hum ??= this.makeHum();
    const g = this.hum.gain;
    g.cancelScheduledValues(at);
    g.setTargetAtTime(1, at, 0.3);
    g.setTargetAtTime(0, at + QUIET_S, 1);
  }

  private makeHum(): GainNode {
    const { ctx } = this;
    const [out, low, drift, depth, slow] = [ctx.createGain(), ctx.createBiquadFilter(), ctx.createGain(), ctx.createGain(), ctx.createOscillator()];
    out.gain.value = 0;
    low.type = 'lowpass';
    low.frequency.value = 400;
    slow.frequency.value = 0.09;
    depth.gain.value = 0.1;
    slow.connect(depth).connect(drift.gain);
    slow.start();
    // 240 and 360 are for small speakers, which cannot do the low two
    for (const [hz, gain] of [[60, 0.006], [120, 0.005], [240, 0.003], [360, 0.0015]] as const) {
      const [wave, g] = [ctx.createOscillator(), ctx.createGain()];
      wave.frequency.value = hz;
      g.gain.value = gain;
      wave.connect(g).connect(low);
      wave.start();
    }
    low.connect(drift).connect(out).connect(this.bus);
    return out;
  }
}
