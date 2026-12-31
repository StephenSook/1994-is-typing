// Movement that asks for a frame only while something moves. At rest the room draws nothing.

export type Ease = (t: number) => number;

/** The same curve as cubic-bezier(x1, y1, x2, y2) in CSS. */
export function bezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const at = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < x) lo = mid; else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}

export const EASE = {
  press: bezier(0.2, 0, 0.2, 1),
  drawer: bezier(0.3, 0.9, 0.3, 1),
  fall: bezier(0.55, 0, 0.9, 0.5),
  smooth: bezier(0.45, 0.05, 0.25, 1),
  straight: (t: number) => t,
};

interface Track { from: number; to: number; start: number; ms: number; ease: Ease; set: (v: number) => void; done?: (() => void) | undefined }

export interface Clockwork {
  now: () => number;
  ask: (run: () => void) => void;
  /** Runs once later, without drawing. Returns how to call it off. */
  wait: (ms: number, run: () => void) => () => void;
}

const browser: Clockwork = {
  now: () => performance.now(),
  ask: (run) => { requestAnimationFrame(run); },
  wait: (ms, run) => { const id = setTimeout(run, ms); return () => clearTimeout(id); },
};

/** Runs numbers from one value to another, and calls draw() once per frame while any of them runs. */
export class Motion {
  /** With reduced motion every change is made at once. */
  still = false;
  private tracks = new Map<string, Track>();
  private waits = new Map<string, () => void>();
  private asked = false;
  private dirty = false;
  private stopped = false;

  constructor(private readonly draw: () => void, private readonly clock: Clockwork = browser) {}

  get moving(): boolean { return this.tracks.size > 0; }

  /** Move the value called `name`. A new move of the same name takes over from the old one. */
  go(name: string, from: number, to: number, ms: number, ease: Ease, set: (v: number) => void, done?: () => void): void {
    this.tracks.delete(name);
    if (this.still || ms <= 0) {
      set(to);
      done?.();
      this.redraw();
      return;
    }
    set(from);
    this.tracks.set(name, { from, to, start: this.clock.now(), ms, ease, set, done });
    this.redraw();
  }

  /** Do something a little later. With reduced motion it is done at once, unless `always` is set. */
  after(name: string, ms: number, run: () => void, always = false): void {
    this.waits.get(name)?.();
    this.waits.delete(name);
    if (this.stopped) return;
    if (ms <= 0 || (this.still && !always)) { run(); return; }
    this.waits.set(name, this.clock.wait(ms, () => { this.waits.delete(name); run(); }));
  }

  cancel(name: string): void {
    this.tracks.delete(name);
    this.waits.get(name)?.();
    this.waits.delete(name);
  }

  /** Puts every running move at its end. Used when motion is switched off half way. */
  finish(): void {
    for (const [name, t] of [...this.tracks]) {
      this.tracks.delete(name);
      t.set(t.to);
      t.done?.();
    }
    this.redraw();
  }

  /** Ask for one new picture. Many calls before the next frame still make one. */
  redraw(): void {
    this.dirty = true;
    if (this.asked || this.stopped) return;
    this.asked = true;
    this.clock.ask(() => this.step());
  }

  stop(): void {
    this.stopped = true;
    this.tracks.clear();
    for (const off of this.waits.values()) off();
    this.waits.clear();
  }

  private step(): void {
    this.asked = false;
    if (this.stopped) return;
    const now = this.clock.now();
    for (const [name, t] of [...this.tracks]) {
      const k = Math.min(1, Math.max(0, (now - t.start) / t.ms));
      t.set(t.from + (t.to - t.from) * t.ease(k));
      if (k >= 1 && this.tracks.get(name) === t) {
        this.tracks.delete(name);
        t.done?.();
      }
    }
    if (this.dirty || this.tracks.size) {
      this.dirty = false;
      this.draw();
    }
    if (this.tracks.size) this.redraw();
  }
}
