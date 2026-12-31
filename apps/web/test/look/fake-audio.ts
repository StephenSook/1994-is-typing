// A stand-in for the browser's audio: it plays nothing and writes down what would play, and when.
import { vi } from 'vitest';

interface Param { value: number; calls: [name: string, value: number, at: number][] }
export interface Played { kind: 'wave' | 'noise'; from: number; to: number; hz: Param; gain: number }

const param = (value = 0): Param & Record<string, unknown> => {
  const p: Param & Record<string, unknown> = { value, calls: [] };
  for (const name of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) {
    p[name] = (a: number, b: number) => { p.calls.push(name === 'cancelScheduledValues' ? [name, NaN, a] : [name, a, b]); return p; };
  }
  return p;
};

export class FakeAudio {
  static made: FakeAudio[] = [];
  currentTime = 0;
  sampleRate = 1000;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  destination = {};
  played: Played[] = [];
  gains: { gain: Param }[] = [];
  /** as a browser: sound may start only inside a tap */
  static allowed = true;

  constructor() { FakeAudio.made.push(this); }
  resume = vi.fn(async () => { if (!FakeAudio.allowed) return new Promise<void>(() => undefined); this.state = 'running'; });
  suspend = vi.fn(async () => { this.state = 'suspended'; });
  close = vi.fn(async () => { this.state = 'closed'; });

  private node<T extends object>(more: T): T & { connect: (to: unknown) => unknown } { return { ...more, connect: (to) => to }; }
  createGain() { const g = this.node({ gain: param(1) }); this.gains.push(g); return g; }
  createBiquadFilter() { return this.node({ type: '', frequency: param(), Q: param() }); }
  createStereoPanner() { return this.node({ pan: param() }); }
  createDynamicsCompressor() { return this.node({ threshold: param(), ratio: param(), knee: param(), attack: param(), release: param() }); }
  createBuffer(_: number, length: number) { return { getChannelData: () => new Float32Array(length) }; }
  createBufferSource() { return this.source('noise'); }
  createOscillator() { return this.source('wave'); }
  private source(kind: Played['kind']) {
    const one: Played = { kind, from: NaN, to: Infinity, hz: param(), gain: 0 };
    return this.node({ frequency: one.hz, buffer: null, type: '', loop: false, loopStart: 0, start: (at = 0) => { one.from = at; this.played.push(one); }, stop: (at: number) => { one.to = at; } });
  }
}
