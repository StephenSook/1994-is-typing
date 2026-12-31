// What moves when the state changes, and when. It turns a set of dials and knows nothing about
// how they are drawn, so the 3D room, the still picture and the tests all share the same timing.
import { KEY_COUNT, keyFor, keyNumber } from './keys.ts';
import { EASE, type Ease, type Motion } from './motion.ts';
import type { RoomEvent, RoomState } from './state.ts';

export const MOST_PAPERS = 8;
export const DISKS = 5;
/** So many papers, and the pile stands no longer straight. */
export const LEANS_FROM = 5;

/** Every value goes from 0 to 1 unless a comment says otherwise. */
export interface Dials {
  /** 1 is evening with the lamp on, 0 is night. */
  lamp: number;
  /** The old screen's light on the desk. */
  light: number;
  /** 0 is the desk, 1 is right in front of the glass. */
  view: number;
  drawer: number;
  /** How far the lamp's chain is pulled down, and its swing from -1 to 1. */
  pull: number;
  swing: number;
  /** The lit switch of the power strip. */
  rocker: number;
  bell: number;
  /** 1 when the sticky note has dropped. */
  note: number;
  /** Printed lines that have come out, 0 and up. */
  printed: number;
  /** For each paper: 0 is not there, 1 is down on the spike. */
  papers: number[];
  /** 1 when the pile of papers leans over. */
  lean: number;
  /** For each disk: 1 is pulled up a little. */
  disks: number[];
  /** For each key by its number: 1 is down. */
  keys: number[];
  breath: number;
  /** From -1 to 1. */
  tail: number;
  head: number;
  eyes: number;
}

type Plain = 'lean' | 'lamp' | 'light' | 'view' | 'drawer' | 'rocker' | 'bell' | 'note' | 'head' | 'pull';

export interface Stage { draw(dials: Dials): void }

const on = (yes: boolean) => (yes ? 1 : 0);
const lampOn = (s: RoomState) => on(!s.night && !s.cut);
const lightOf = (s: RoomState) => (s.cut || s.power === 'stopped' ? 0 : Math.min(1, Math.max(0, s.light)));
const isUsed = (s: RoomState, i: number) => s.program !== null && s.disks[i]?.id === s.program;

/** The dials with nothing moving. */
export function dialsFor(s: RoomState): Dials {
  return {
    lamp: lampOn(s),
    light: lightOf(s),
    view: on(s.view === 'screen'),
    drawer: on(s.drawer === 'open'),
    pull: 0,
    swing: 0,
    rocker: on(!s.cut),
    bell: 0,
    note: on(s.cut),
    printed: s.printed.length,
    papers: Array.from({ length: MOST_PAPERS }, (_, i) => on(i < s.papers)),
    lean: on(s.papers >= LEANS_FROM),
    disks: Array.from({ length: DISKS }, (_, i) => on(isUsed(s, i))),
    keys: Array.from({ length: KEY_COUNT + 1 }, () => 0),
    breath: 0,
    tail: 0,
    head: on(s.cut),
    eyes: on(s.cut),
  };
}

const PURR_MS = 4800;

export class Moves {
  private purring = false;
  private rings = 0;

  constructor(readonly dials: Dials, private readonly motion: Motion, private readonly tell: (e: RoomEvent) => void) {}

  change(was: RoomState, is: RoomState): void {
    if (was.view !== is.view) this.look(is.view);
    if (was.power !== is.power) this.tell({ type: 'power', power: is.power });
    if (was.night !== is.night) this.night(is.night);
    if (was.cut !== is.cut) this.cut(is.cut);
    if (lampOn(was) !== lampOn(is)) this.turn('lamp', lampOn(is), is.cut ? 70 : 260, EASE.press);
    if (lightOf(was) !== lightOf(is)) this.turn('light', lightOf(is), is.cut ? 70 : 180, EASE.press);
    if (was.drawer !== is.drawer) this.drawer(is.drawer === 'open');
    if (was.papers !== is.papers) this.papers(was.papers, is.papers);
    if (was.printed !== is.printed) this.print(was.printed, is.printed);
    this.disk(was, is);
  }

  /** A key goes down and comes up again. */
  press(letter: string): void {
    const key = keyFor(letter);
    if (!key) return;
    this.tell({ type: 'key', key });
    if (this.motion.still) return;
    const n = keyNumber(key);
    this.motion.go(`key-${n}`, 1, 0, 130, EASE.press, (v) => { this.dials.keys[n] = v; });
  }

  /** The visitor touched the cat. */
  cat(): void {
    if (this.dials.eyes > 0) {
      this.flick();
      return;
    }
    if (this.purring) return;
    this.purring = true;
    this.tell({ type: 'cat-purrs' });
    this.flick();
    // three slow breaths, then the room rests again
    this.motion.go('breath', 0, 3, PURR_MS, EASE.straight, (v) => { this.dials.breath = (1 - Math.cos(v * Math.PI * 2)) / 2; });
    this.motion.after('purr', PURR_MS, () => this.hush(), true);
  }

  /** The visitor hit the bell. */
  bell(): void {
    this.rings += 1;
    this.tell({ type: 'bell', rings: this.rings });
    this.motion.after('rings', 1600, () => { this.rings = 0; }, true);
    this.turn('bell', 0, 260, EASE.press, 1);
  }

  private turn(name: Plain, to: number, ms: number, ease: Ease, from = this.dials[name], done?: () => void): void {
    this.motion.go(name, from, to, ms, ease, (v) => { this.dials[name] = v; }, done);
  }

  private hush(): void {
    this.motion.cancel('purr');
    this.motion.cancel('breath');
    this.dials.breath = 0;
    if (!this.purring) return;
    this.purring = false;
    this.tell({ type: 'cat-stops' });
    this.motion.redraw();
  }

  private flick(): void {
    this.motion.go('tail', 0, 1, 900, EASE.straight, (v) => { this.dials.tail = Math.sin(v * Math.PI * 3) * (1 - v); });
  }

  private look(view: 'desk' | 'screen'): void {
    const to = on(view === 'screen');
    this.tell({ type: 'view', view, done: false });
    this.turn('view', to, to ? 500 : 560, EASE.smooth, undefined, () => this.tell({ type: 'view', view, done: true }));
  }

  private night(dark: boolean): void {
    this.tell({ type: 'night', on: dark });
    this.turn('pull', 0, 220, EASE.press, 1);
    this.motion.go('swing', 0, 1, 1400, EASE.straight, (v) => { this.dials.swing = Math.sin(v * Math.PI * 6) * (1 - v) ** 2; });
  }

  private cut(out: boolean): void {
    const d = this.dials;
    this.tell({ type: 'cut', on: out });
    this.turn('rocker', on(!out), 90, EASE.press);
    if (!out) {
      this.motion.cancel('note-late');
      this.turn('note', 0, 420, EASE.smooth);
      this.motion.after('cat', 900, () => this.sleep());
      return;
    }
    this.hush();
    this.motion.after('note-late', 260, () => {
      this.tell({ type: 'note-falls' });
      this.turn('note', 1, 380, EASE.fall);
    });
    this.motion.after('cat', 420, () => {
      d.eyes = 1;
      this.tell({ type: 'cat-wakes' });
      this.flick();
      this.turn('head', 1, 620, EASE.smooth);
    });
  }

  private sleep(): void {
    this.turn('head', 0, 900, EASE.smooth, undefined, () => {
      this.dials.eyes = 0;
      this.tell({ type: 'cat-sleeps' });
    });
  }

  private drawer(open: boolean): void {
    this.tell({ type: 'drawer', open });
    this.turn('drawer', on(open), 420, EASE.drawer);
  }

  private papers(was: number, is: number): void {
    const d = this.dials;
    for (let i = 0; i < MOST_PAPERS; i++) {
      const name = `paper-${i}`;
      if (i >= was && i < is) {
        this.motion.after(name, (i - was) * 120, () => {
          this.motion.go(name, d.papers[i]!, 1, 320, EASE.fall, (v) => { d.papers[i] = Math.max(v, 0.001); }, () => this.tell({ type: 'paper-lands', count: i + 1 }));
        });
      } else if (i >= is && i < was) {
        this.motion.after(name, (Math.min(was, MOST_PAPERS) - 1 - i) * 90, () => {
          this.motion.go(name, d.papers[i]!, 0, 260, EASE.press, (v) => { d.papers[i] = v; }, () => this.tell({ type: 'paper-leaves', count: i }));
        });
      }
    }
    const leans = on(is >= LEANS_FROM);
    if (leans !== on(was >= LEANS_FROM)) this.motion.after('lean-late', leans ? 420 : 0, () => this.turn('lean', leans, 460, EASE.smooth));
    // more papers than the spike holds: nothing new to see, but the sound is still true
    if (is > was && is > MOST_PAPERS) this.tell({ type: 'paper-lands', count: is });
  }

  private print(was: readonly string[], is: readonly string[]): void {
    const d = this.dials;
    this.motion.cancel('print');
    const goesOn = is.length >= was.length && was.every((line, i) => line === is[i]);
    if (!goesOn) d.printed = 0;       // another receipt: the old one was torn off
    const step = () => {
      if (d.printed >= is.length) return;
      d.printed = Math.floor(d.printed) + 1;
      this.tell({ type: 'printer-line', line: d.printed });
      this.motion.redraw();
      this.motion.after('print', 60, step);
    };
    this.motion.redraw();
    this.motion.after('print', 60, step);
  }

  private disk(was: RoomState, is: RoomState): void {
    for (let i = 0; i < DISKS; i++) {
      const to = on(isUsed(is, i));
      if (to === on(isUsed(was, i))) continue;
      this.motion.go(`disk-${i}`, this.dials.disks[i]!, to, 240, EASE.smooth, (v) => { this.dials.disks[i] = v; });
    }
    if (was.program !== is.program) this.tell({ type: 'disk', id: is.program });
  }
}
