// The sounds of the room, all made in code. Make one for the page; it waits for the first tap by itself.
//   const sounds = new Sounds();
//   sounds.play('saved');                        // a name from SoundName. Dropped when muted, hidden or before a tap.
//   sounds.typed(typedBytes(before, after));     // one click for each letter the old screen really showed
//   sounds.machine(true);                        // the hum. 'power-cut' ends it and 'power-back' starts it.
//   sounds.mute(true); sounds.setLevel(5);       // 0 to 7, remembered
//   useSyncExternalStore(sounds.subscribe, sounds.now);   // { level, muted }
import type { Engine } from './engine.ts';
import type { SoundName } from './recipes.ts';

export type { SoundName } from './recipes.ts';
export interface Loudness { level: number; muted: boolean }
interface Options {
  /** phones start muted. Without this: a screen that is touched. */
  phone?: boolean;
  load?: () => Promise<{ Engine: typeof Engine }>;
}

const KEPT = '1994-sound';
/** A sound asked for by the first tap itself may wait this long for the code and for the browser. */
const FIRST_MS = 400;

export class Sounds {
  private state: Loudness;
  private ctx: AudioContext | null = null;
  private engine: Engine | null = null;
  private loading = false;
  private ended = false;
  private running = false;
  private first: { name: SoundName; at: number } | null = null;
  private readonly heard = new Set<() => void>();

  constructor(private readonly options: Options = {}) {
    const phone = options.phone ?? window.matchMedia('(pointer: coarse)').matches;
    this.state = { level: 3, muted: phone, ...kept() };
    for (const name of ['pointerup', 'keydown', 'click'] as const) window.addEventListener(name, this.tap, true);
    document.addEventListener('visibilitychange', this.seen);
  }

  readonly now = (): Loudness => this.state;
  readonly subscribe = (run: () => void): (() => void) => { this.heard.add(run); return () => this.heard.delete(run); };

  play(name: SoundName): void {
    if (this.ready()) this.engine!.play(name);
    else if (this.ctx && !document.hidden && !this.state.muted) this.first = { name, at: performance.now() }; // still waking up
    if (name === 'power-cut') this.running = false;
    if (name === 'power-back') this.running = true;
  }

  typed(letters: readonly number[]): void {
    if (this.ready()) this.engine!.typed(letters);
  }

  machine(on: boolean): void {
    this.running = on;
    if (this.ready()) this.engine!.machine(on);
  }

  mute(muted: boolean): void { this.change({ ...this.state, muted }); }
  setLevel(level: number): void { this.change({ level: Math.min(7, Math.max(0, Math.round(level))), muted: false }); }

  end(): void {
    this.ended = true;
    for (const name of ['pointerup', 'keydown', 'click'] as const) window.removeEventListener(name, this.tap, true);
    document.removeEventListener('visibilitychange', this.seen);
    void this.ctx?.close();
    this.ctx = this.engine = null;
  }

  // ---------- inside ----------

  private ready(): boolean {
    return !!this.engine && this.ctx?.state === 'running' && !document.hidden && !this.state.muted;
  }

  /** Browsers allow sound only from inside a tap, so the audio starts here and its code follows. */
  private readonly tap = (): void => {
    if (this.ended || this.state.muted || document.hidden || typeof AudioContext !== 'function') return;
    this.ctx ??= new AudioContext({ latencyHint: 'interactive' });
    if (this.ctx.state !== 'running') void this.ctx.resume().then(this.begin, () => undefined);
    if (this.engine || this.loading) return;
    this.loading = true;
    const load = this.options.load ?? (() => import('./engine.ts'));
    load().then((m) => {
      if (!this.ctx) return;
      this.engine = new m.Engine(this.ctx);
      this.engine.level(this.state.muted ? 0 : this.state.level);
      this.begin();
    }, () => { this.loading = false; }); // no sound is never an error: the next tap tries again
  };

  private readonly begin = (): void => {
    if (!this.ready()) return;
    this.engine!.machine(this.running);
    if (this.first && performance.now() - this.first.at < FIRST_MS) this.engine!.play(this.first.name);
    this.first = null;
  };

  private readonly seen = (): void => {
    if (!this.ctx) return;
    this.engine?.silence();
    // Firefox can close the audio context during a reload before suspension finishes.
    if (document.hidden) {
      const suspended = this.ctx.suspend();
      if (import.meta.env.MODE === 'pages') void suspended.catch((error: DOMException) => {
        if (error.name !== 'InvalidStateError') throw error;
      });
    } else if (!this.state.muted) void this.ctx.resume().then(this.begin, () => undefined);
  };

  private change(to: Loudness): void {
    this.state = to;
    this.first = null;
    try { localStorage.setItem(KEPT, JSON.stringify(to)); } catch { /* a private window may refuse: then it is only for now */ }
    this.engine?.level(to.muted ? 0 : to.level);
    if (!to.muted) this.tap();
    else window.setTimeout(() => { if (this.state.muted) void this.ctx?.suspend(); }, 60); // the speaker may sleep
    for (const run of this.heard) run();
  }
}

function kept(): Partial<Loudness> {
  try {
    const k = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Partial<Loudness>;
    return Number.isInteger(k.level) && k.level! >= 0 && k.level! <= 7 && typeof k.muted === 'boolean' ? { level: k.level!, muted: k.muted } : {};
  } catch { return {}; }
}
