// The old screen on a page. Give it an empty element, then pictures and wishes; it draws only when something changed.
//   const v = new OldScreenView(element);   v.show(state);   v.set({ glass: 'room', power: 'off' });   v.end();
// v.flat is the bare picture with no glass on it (for a 3D texture; onDraw says when it changed).
// v.light() is its mean colour (for the glow on the desk).
// Place the element with left and top, or move it by whole display pixels: a transform by part of a pixel blurs it.
// Measured with crt.html, measure(), on an Apple M5 Pro in Chrome, waiting for the card, at pixel ratio 2:
//   a typed letter .7 ms, a whole new screen 2.1 ms, only the light passes .5 ms, painting one changed row .03 ms.
//   The same without a graphics card (lights computed by the processor): 9.3 ms, 9.6 ms, 5.3 ms.
import { loadAtlas, type Atlas } from './atlas.ts';
import { fitCell, type Fit } from './fit.ts';
import { columnsThatFit, follow, type Box } from './follow.ts';
import { Glass } from './glass.ts';
import { letterTable } from './letters.ts';
import { averageColour, Painter, type Corner } from './paint.ts';
import type { ScreenState } from './state.ts';
import { DARK, dimFor, RUNNING, tubeAt, type Tube } from './tube.ts';

export interface Wishes {
  /** off = the bare letters. window = flat glass. room = slightly bent glass with a dark border. */
  glass: 'off' | 'window' | 'room';
  /** 1 = letters 8 units wide, 2 = 16 */
  zoom: number;
  /** thicker letters with bigger dots, from pixel ratio 2 on */
  heavy: boolean;
  /** follow mode: at most this many units wide and this many rows high, moving with the typing */
  room: { width: number; rows: number } | null;
  box: Box | null;
  /** follow mode without a box: the part to stay at. Without this one it goes where the cursor is. */
  near: Box | null;
  power: 'on' | 'off';
  /** seconds since the machine last spoke */
  age: number;
  /** for people who asked for less movement: no blinking, no opening and closing, and no glass */
  still: boolean;
  onDraw: (() => void) | null;
  onLetters: ((ok: boolean) => void) | null;
}

/** The real cursor goes on and off about 1.9 times a second. Blinking letters go half as fast. */
const CURSOR_MS = 1000 / 1.9 / 2;
const EDGE = 20;
const BEND = 0.011;

type Pair = readonly [number, number];
/** The room glass at the place u shows the picture point bent(u). Both run from -1 to 1 over the whole glass, as in glass.ts. */
export const bent = ([x, y]: Pair): Pair => [x * (1 + BEND * y * y), y * (1 + BEND * x * x)];
/** The place on the glass where the picture point p is seen. */
export function straightened(p: Pair): Pair {
  let u = p;
  for (let i = 0; i < 4; i++) u = [p[0] / (1 + BEND * u[1] * u[1]), p[1] / (1 + BEND * u[0] * u[0])];
  return u;
}

export class OldScreenView {
  readonly flat = document.createElement('canvas');
  /** For measuring: pictures drawn, and what the last one cost. */
  readonly cost = { draws: 0, paintMs: 0, glassMs: 0, cells: 0 };
  private glassCanvas = document.createElement('canvas');
  private glass: Glass | null | undefined;
  private want: Wishes = { glass: 'window', zoom: 1, heavy: false, room: null, box: null, near: null, power: 'on', age: 0, still: false, onDraw: null, onLetters: null };
  private screen: ScreenState | null = null;
  private atlas: Atlas | null = null;
  private fit: Fit = fitCell(1, 1);
  private painter: Painter | null = null;
  private image: ImageData | null = null;
  private corner: Corner = { col: 0, row: 0 };
  private tube: { way: 'on' | 'off'; from: number } | null = null;
  private frame = 0;
  private blink = 0;
  private lit = true;
  private dirty = true;
  private arrived = false;
  private inView = true;
  private ended = false;
  private readonly watch: (() => void)[] = [];

  constructor(private readonly host: HTMLElement) {
    this.flat.className = 'crt-flat';
    host.append(this.flat);
    this.addGlass();
    const listen = (on: EventTarget, name: string, run: () => void) => { on.addEventListener(name, run); this.watch.push(() => on.removeEventListener(name, run)); };
    listen(window, 'resize', () => this.layout());
    // A window of the desk can have moved.
    for (const name of ['pointerup', 'keyup', 'transitionend', 'animationend']) listen(window, name, () => this.ask());
    listen(document, 'visibilitychange', () => this.ask());
    if (typeof IntersectionObserver === 'function') {
      const seen = new IntersectionObserver((e) => { this.inView = e.at(-1)!.isIntersecting; this.ask(); }, { rootMargin: '80px' });
      seen.observe(host);
      this.watch.push(() => seen.disconnect());
    }
    this.layout();
  }

  show(screen: ScreenState | null): void {
    const newShape = screen?.rows !== this.screen?.rows || screen?.cols !== this.screen?.cols;
    this.screen = screen;
    if (newShape) this.layout();
    this.ask();
  }

  set(wishes: Partial<Wishes>): void {
    const old = this.want;
    this.want = { ...old, ...wishes };
    if (old.power !== this.want.power) this.tube = this.want.still || this.want.glass === 'off' ? null : { way: this.want.power, from: performance.now() };
    if (old.glass !== this.want.glass || old.still !== this.want.still || old.zoom !== this.want.zoom || old.heavy !== this.want.heavy || old.room?.width !== this.want.room?.width || old.room?.rows !== this.want.room?.rows) this.layout();
    this.dirty = true;
    this.ask();
  }

  /** The part of the old screen that is shown now. */
  get shows(): { row: number; col: number; rows: number; cols: number } {
    const { fit, painter } = this;
    return { ...this.corner, rows: painter ? painter.height / fit.h : this.screen?.rows ?? 25, cols: painter ? painter.width / fit.w : this.screen?.cols ?? 80 };
  }

  /** The top left corner of a letter's cell, in the units of getBoundingClientRect(). For a line from the page to a box. */
  placeOf(row: number, col: number): [number, number] {
    const { fit, corner, shows, want } = this;
    const room = want.glass === 'room';
    const edge = room ? parseFloat(this.host.style.getPropertyValue('--crt-edge')) || 0 : 0;
    const [w, h] = [shows.cols * fit.cssWidth + 2 * edge, shows.rows * fit.cssHeight + 2 * edge];
    let [x, y] = [edge + (col - corner.col) * fit.cssWidth, edge + (row - corner.row) * fit.cssHeight];
    if (room && this.wantsGlass && this.glass) {
      const [u, v] = straightened([(x / w) * 2 - 1, (y / h) * 2 - 1]);
      [x, y] = [((u + 1) / 2) * w, ((v + 1) / 2) * h];
    }
    const at = this.host.getBoundingClientRect();
    const scale = this.host.offsetWidth ? at.width / this.host.offsetWidth : 1;
    return [at.left + x * scale, at.top + y * scale];
  }

  /** The mean colour of the picture, 0 to 255, black while it is dark. */
  light(): [number, number, number] {
    if (!this.screen || !this.atlas || this.want.power === 'off') return [0, 0, 0];
    return averageColour(this.screen, letterTable(this.screen.table), this.atlas);
  }

  end(): void {
    this.ended = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.blink);
    for (const stop of this.watch) stop();
    this.glass?.end();
    this.flat.remove();
    this.glassCanvas.remove();
  }

  /** Draws at once and waits for the card, for measuring. at = a moment of the opening or closing tube, for pictures. */
  drawNow(at?: { way: 'on' | 'off'; ms: number }): void {
    const now = performance.now();
    if (at) this.tube = { way: at.way, from: now - at.ms };
    this.dirty = true;
    this.draw(now);
    this.glass?.finish();
    if (at) { cancelAnimationFrame(this.frame); clearTimeout(this.blink); this.tube = null; }
  }

  // ---------- inside ----------

  private get wantsGlass(): boolean { return this.want.glass !== 'off' && !this.want.still; }

  private addGlass(): void {
    const c = this.glassCanvas;
    c.className = 'crt-glass';
    c.addEventListener('webglcontextlost', (e) => {
      if (this.ended) return;
      // the flat picture takes over at once, until the browser gives the card back
      e.preventDefault();
      this.glass = null;
      this.layout();
    });
    c.addEventListener('webglcontextrestored', () => { this.glass = undefined; this.layout(); });
    this.host.append(c);
  }

  private layout(): void {
    if (this.ended) return;
    const ratio = window.devicePixelRatio || 1;
    const { zoom, heavy, room, glass } = this.want;
    const fit = fitCell(ratio, zoom, heavy);
    const all = { cols: this.screen?.cols ?? 80, rows: this.screen?.rows ?? 25 };
    const cols = room ? columnsThatFit(room.width, fit.cssWidth, all.cols) : all.cols;
    const rows = room ? Math.min(room.rows, all.rows) : all.rows;
    if (this.wantsGlass && this.glass === undefined) this.glass = Glass.on(this.glassCanvas);
    const bright = this.wantsGlass && this.glass;
    const edge = glass === 'room' ? Math.round(EDGE * ratio) : 0;

    if (this.atlas && fit.font !== this.fit.font) this.atlas = null;
    this.fit = fit;
    if (!this.atlas) this.load(fit);
    const [w, h] = [cols * fit.w, rows * fit.h];
    if (this.atlas && (!this.painter || this.painter.fit.font !== fit.font || this.painter.width !== w || this.painter.height !== h || this.flat.width !== w || this.flat.height !== h)) {
      this.painter = new Painter(this.atlas, fit, cols, rows);
      this.arrived = false;
      this.image = typeof ImageData === 'function' ? new ImageData(this.painter.bytes, w, h) : null;
      this.flat.width = w;
      this.flat.height = h;
      this.corner = { col: Math.min(this.corner.col, all.cols - cols), row: Math.min(this.corner.row, all.rows - rows) };
      if (this.glass) this.glass.resize(this.painter);
    } else if (this.painter && this.glass && bright) {
      this.glass.resize(this.painter);
    }
    const size = (c: HTMLCanvasElement, width: number, height: number) => { c.style.width = `${width / ratio}px`; c.style.height = `${height / ratio}px`; };
    size(this.flat, w, h);
    if (bright) {
      this.glassCanvas.width = w + 2 * edge;
      this.glassCanvas.height = h + 2 * edge;
      size(this.glassCanvas, w + 2 * edge, h + 2 * edge);
    }
    this.host.style.width = `${(w + 2 * edge) / ratio}px`;
    this.host.style.height = `${(h + 2 * edge) / ratio}px`;
    this.host.style.setProperty('--crt-edge', `${edge / ratio}px`);
    this.host.style.setProperty('--crt-letter', `${fit.cssWidth}px`);
    this.host.dataset.glass = bright ? glass : 'off';
    this.dirty = true;
    this.ask();
  }

  private load(fit: Fit): void {
    loadAtlas(fit.font).then((atlas) => {
      if (this.ended || this.fit.font !== fit.font) return;
      this.atlas = atlas;
      this.painter = null;
      this.want.onLetters?.(true);
      this.layout();
    }, (e: unknown) => {
      if (this.ended) return;
      console.warn('The letters of the old screen did not load:', e);
      this.want.onLetters?.(false);
    });
  }

  private ask(): void {
    if (this.ended || this.frame) return;
    this.frame = requestAnimationFrame((now) => { this.frame = 0; this.draw(now); });
  }

  private draw(now: number): void {
    const { painter, image, screen, want } = this;
    if (this.ended || !painter || document.hidden || !this.inView) return;
    const on = want.power === 'on';
    const moving = this.tube ? tubeAt(this.tube.way, now - this.tube.from) : null;
    if (moving?.done) this.tube = null;
    const tube: Tube = moving ?? (on ? RUNNING : DARK);

    this.snap();
    const start = performance.now();
    let cells = 0;
    if (screen) {
      const table = letterTable(screen.table);
      if (this.walk(follow(screen, table, painter, this.arrived ? this.corner : null, want.box ?? want.near))) this.ask();
      this.lit = want.still || Math.floor(now / CURSOR_MS) % 2 === 0;
      const painted = painter.paint(screen, table, this.corner, this.lit, want.still || Math.floor(now / CURSOR_MS / 2) % 2 === 0);
      if (painted) {
        cells = painted.cells;
        if (image) this.flat.getContext('2d')?.putImageData(image, 0, 0, 0, painted.top, painter.width, painted.bottom - painted.top);
        if (this.wantsGlass) this.glass?.load(painter, painted);
        want.onDraw?.();
      }
    }
    const painted = performance.now();
    if (cells || this.dirty || moving) {
      const dim = on && screen ? dimFor(want.age) : 1;
      const picture = screen ? tube : { ...tube, beam: 0 };
      const ratio = window.devicePixelRatio || 1;
      if (this.wantsGlass && this.glass) {
        this.glass.draw({ px: ratio, edge: want.glass === 'room' ? Math.round(EDGE * ratio) : 0, line: Math.max(2, Math.round(ratio * want.zoom)), bend: want.glass === 'room' ? BEND : 0, tube: picture, dim });
      } else {
        this.flat.style.transform = picture.done && picture.beam ? '' : `scale(${picture.wide}, ${picture.open})`;
        this.flat.style.filter = picture.beam === 1 && dim === 1 ? '' : `brightness(${picture.beam * dim}) saturate(${dim})`;
      }
      this.dirty = false;
      this.cost.draws++;
      this.cost.paintMs = painted - start;
      this.cost.glassMs = performance.now() - painted;
      this.cost.cells = cells;
    }
    if (moving && !moving.done) this.ask();
    clearTimeout(this.blink);
    if (on && screen && !want.still) this.blink = window.setTimeout(() => this.ask(), CURSOR_MS - (now % CURSOR_MS) + 1);
  }

  /** At 90% or 110% zoom the corner of the picture can fall between two dots of the display. The browser then leaves one line of
   *  dots out, or shows one twice. This moves the picture by less than one dot, onto the next whole one. */
  private snap(): void {
    const ratio = window.devicePixelRatio || 1;
    let to = '';
    if (!Number.isInteger(ratio)) {
      const at = this.host.getBoundingClientRect();
      // Not in a picture that is made larger or smaller as a whole: there a dot is not a dot.
      if (Math.abs(at.width - parseFloat(this.host.style.width)) < 0.05) to = [at.left, at.top].map((v) => `${((Math.round(v * ratio) - v * ratio) / ratio).toFixed(4)}px`).join(' ');
    }
    for (const c of [this.flat, this.glassCanvas]) if (c && c.style.translate !== to) c.style.translate = to;
  }

  /** The follow mode moves in whole letters, a few each frame. Returns true while it is on its way. */
  private walk(to: Corner): boolean {
    const step = (from: number, goal: number) => (this.want.still || !this.arrived ? goal : from + Math.sign(goal - from) * Math.ceil(Math.abs(goal - from) / 4));
    this.corner = { col: step(this.corner.col, to.col), row: step(this.corner.row, to.row) };
    this.arrived = true;
    return this.corner.col !== to.col || this.corner.row !== to.row;
  }
}
