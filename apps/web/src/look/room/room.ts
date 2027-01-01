// The room for the page to use: give it an element and the state, and it does the rest.
// First the still picture, then, when the page is quiet, the same picture in 3D.
import { roomButtons, type RoomButton } from './buttons.ts';
import { placesFor, type Places } from './camera.ts';
import { FlatLayer } from './flat.ts';
import { Motion, type Clockwork } from './motion.ts';
import { Moves, dialsFor, type Dials } from './moves.ts';
import { PLACES } from './places.ts';
import type { SceneStage } from './scene.ts';
import { SLOW_FRAME, SpeedWatch, drawsWithoutChip, tooSlow } from './speed.ts';
import { AT_REST, type RoomListener, type RoomState } from './state.ts';
import { StillStage, partOf, wants3d, type Pictures } from './still.ts';

export interface RoomOptions {
  /** An element with class "backroom" and a size of its own. */
  root: HTMLElement;
  state?: Partial<RoomState>;
  /** Folder of the pictures and room.glb. */
  base?: string;
  /** 'auto' waits for a quiet page. 'now' does not wait. 'never' keeps the still picture. */
  live?: 'auto' | 'now' | 'never';
  /** Use 3D even where the browser has to draw it without a graphics chip. For pictures and tests. */
  evenIfSlow?: boolean;
  onEvent?: RoomListener;
  /** Called with every place after a change of size and in every frame of a camera move. */
  onPlaces?: (places: Places) => void;
  /** For tests. */
  now?: () => Date;
  clock?: Clockwork;
  reduced?: boolean;
  open?: (canvas: HTMLCanvasElement) => Promise<SceneStage>;
}

export interface RoomStats {
  mode: 'still' | 'live';
  /** Pictures drawn since the start. At rest this number stands still. */
  draws: number;
  triangles: number;
  calls: number;
  /** Milliseconds from the start of loading 3D to its first picture. */
  readyAfter: number | null;
  /** Why the room stays a still picture, when it does. */
  why: string | null;
}

const LESS_MOTION = 'the visitor asked for less movement';
const TOO_SLOW = 'this computer draws 3D too slowly';
/** The first pictures are tried out behind the still one, and not for longer than this. */
const TRY = 1000;
const quiet = (run: () => void) => {
  const soon = () => ('requestIdleCallback' in window ? requestIdleCallback(run, { timeout: 4000 }) : setTimeout(run, 600));
  if (document.readyState === 'complete') soon(); else window.addEventListener('load', soon, { once: true });
};
const holds = (a: Pictures['part'], b: Pictures['part']) => a.x <= b.x + 0.001 && a.y <= b.y + 0.001 && a.x + a.width >= b.x + b.width - 0.001 && a.y + a.height >= b.y + b.height - 0.001;

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export class Room {
  private now: RoomState;
  private readonly root: HTMLElement;
  private readonly dials: Dials;
  private readonly motion: Motion;
  private readonly moves: Moves;
  private readonly still: StillStage;
  private readonly flat: FlatLayer;
  private readonly off: (() => void)[] = [];
  private scene: SceneStage | undefined;
  private canvas: HTMLCanvasElement | undefined;
  private size = { width: 0, height: 0 };
  private dots = 1;
  private draws = 0;
  private readonly speed = new SpeedWatch();
  private lastView = 0;
  private readyAfter: number | null = null;
  private why: string | null = null;
  private gone = false;
  private opening = false;

  constructor(private readonly options: RoomOptions) {
    this.root = options.root;
    this.now = { ...AT_REST, ...options.state };
    this.dials = dialsFor(this.now);
    this.lastView = this.dials.view;
    this.motion = new Motion(() => this.draw(), options.clock);
    this.moves = new Moves(this.dials, this.motion, (e) => options.onEvent?.(e));
    this.still = new StillStage(this.root, options.base ?? import.meta.env.BASE_URL + 'room/', this.dials.lamp ? 'day' : 'night');
    this.flat = new FlatLayer(this.root.ownerDocument, options.now);
    this.still.stage.append(this.flat.root);
    this.flat.drawDisks(this.now.disks);
    this.flat.power(this.now);
    this.root.dataset.mode = 'still';
    this.followSettings();
    this.resize();
    this.flat.start();
    if (options.live !== 'never') (options.live === 'now' ? (run: () => void) => run() : quiet)(() => void this.goLive());
  }

  get state(): RoomState { return this.now; }

  /** Tell the room what is true now. It shows the difference. */
  set(next: Partial<RoomState>): void {
    const was = this.now;
    this.now = { ...was, ...next };
    // a new list with the same things in it is no news
    if (same(was.printed, this.now.printed)) this.now.printed = was.printed;
    if (same(was.disks, this.now.disks)) this.now.disks = was.disks;
    if (this.now.disks !== was.disks) this.flat.drawDisks(this.now.disks);
    if (this.now.power !== was.power || this.now.cut !== was.cut) this.flat.power(this.now);
    if (this.now.printed !== was.printed && this.now.printed.length) this.scene?.receipt(this.now.printed);
    this.moves.change(was, this.now);
  }

  /** One key goes down and up. Give the letter that was typed, or the name of a key. */
  press(letter: string): void { this.moves.press(letter); }

  /** One real read of the disk: its light blinks. */
  read(): void {
    this.flat.read();
    this.options.onEvent?.({ type: 'disk-reads' });
  }

  /** The visitor hit the bell. */
  ring(): void { this.moves.bell(); }

  /** The visitor touched the cat. */
  touchCat(): void { this.moves.cat(); }

  places(): Places { return placesFor(this.size.width, this.size.height, this.dials.view); }

  /** Lay these over the picture as real buttons. Ask again after a change of size or state. */
  buttons(): RoomButton[] { return roomButtons(this.now, this.places()); }

  stats(): RoomStats {
    const s = this.scene?.stats();
    return { mode: this.scene ? 'live' : 'still', draws: this.draws, triangles: s?.triangles ?? 0, calls: s?.calls ?? 0, readyAfter: this.readyAfter, why: this.why };
  }

  destroy(): void {
    this.gone = true;
    for (const off of this.off) off();
    this.motion.stop();
    this.flat.stop();
    this.flat.root.remove();
    this.dropScene(null);
  }

  private followSettings(): void {
    const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    const read = () => {
      this.motion.still = this.options.reduced ?? calm?.matches ?? false;
      if (this.motion.still) this.motion.finish();
    };
    const change = () => {
      read();
      if (this.motion.still) this.dropScene(LESS_MOTION);
      else if (this.options.live !== 'never') void this.goLive();
    };
    read();
    calm?.addEventListener('change', change);
    this.off.push(() => calm?.removeEventListener('change', change));
    // A tab behind others gets no frames. That says nothing about the computer.
    const looked = () => this.speed.again();
    document.addEventListener('visibilitychange', looked);
    this.off.push(() => document.removeEventListener('visibilitychange', looked));
    if (typeof ResizeObserver === 'function') {
      const watch = new ResizeObserver(() => this.resize());
      watch.observe(this.root);
      this.off.push(() => watch.disconnect());
    }
  }

  /** Called by itself when the element changes size. */
  resize(width = this.root.clientWidth, height = this.root.clientHeight): void {
    if (!width || !height || (width === this.size.width && height === this.size.height)) return;
    this.size = { width, height };
    const places = this.places();
    this.still.resize(places.frame);
    this.flat.resize(places.frame);
    if (this.scene && !wants3d(width)) this.dropScene('the window is narrow');
    if (this.scene) {
      this.scene.resize(places.frame, this.dots);
      this.refresh(this.scene);
      // a canvas is empty after a change of size, so draw before the browser shows it
      this.draw();
    } else this.motion.redraw();
    this.options.onPlaces?.(places);
  }

  /** A larger window shows parts of the picture that were cut away. */
  private refresh(scene: SceneStage): void {
    const { frame } = this.places();
    const have = scene.part();
    if (!have || holds(have, partOf(frame))) return;
    void this.still.pictures(frame).then((p) => {
      if (this.scene !== scene) return;
      scene.pictures(p);
      this.motion.redraw();
    });
  }

  private async goLive(): Promise<void> {
    if (this.gone || this.scene || this.opening) return;
    const saves = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    const why = this.motion.still ? LESS_MOTION : !wants3d(this.size.width) ? 'the window is narrow' : saves ? 'the visitor saves data' : null;
    if (why) return this.stay(why);
    if (!this.options.evenIfSlow) {
      // Before the large files are asked for.
      if (!tooSlow.get() && drawsWithoutChip()) tooSlow.remember();
      if (tooSlow.get()) return this.stay(TOO_SLOW);
    }
    this.opening = true;
    const start = performance.now();
    const canvas = document.createElement('canvas');
    canvas.className = 'backroom-live';
    canvas.setAttribute('aria-hidden', 'true');
    try {
      const scene = await (this.options.open ?? this.open)(canvas);
      if (this.gone || this.motion.still || !wants3d(this.size.width)) { scene.dispose(); return; }
      this.dots = Math.min(2, window.devicePixelRatio || 1);
      if (!this.options.evenIfSlow && !(await this.fastEnough(scene))) {
        scene.dispose();
        if (this.gone) return;
        tooSlow.remember();
        return this.stay(TOO_SLOW);
      }
      if (this.gone || this.motion.still || !wants3d(this.size.width)) { scene.dispose(); return; }
      this.scene = scene;
      this.canvas = canvas;
      this.flat.root.before(canvas);
      canvas.addEventListener('webglcontextlost', () => this.dropScene('the browser took the graphics away'));
      // The window may have another size by now.
      scene.resize(this.places().frame, this.dots);
      if (this.now.printed.length) scene.receipt(this.now.printed);
      this.draw();
      this.root.dataset.mode = 'live';
      this.readyAfter = performance.now() - start;
      this.refresh(scene);
    } catch (e) {
      canvas.remove();
      this.stay(e instanceof Error ? e.message : 'no 3D here');
    } finally {
      this.opening = false;
    }
  }

  /** Draws where nobody sees it yet, and waits for the graphics without holding up the page. The first try is small, so even the slowest computer is soon done with it. */
  private async fastEnough(scene: SceneStage): Promise<boolean> {
    const end = this.clock() + TRY;
    const fast = async (dots: number) => {
      scene.resize(this.places().frame, dots);
      // The first picture of a size also builds what the next ones use, so the second one counts.
      for (const counts of [false, true]) {
        const left = end - this.clock();
        if (left <= 0) return false;
        const took = await scene.cost(this.dials, left);
        if (counts) return took <= SLOW_FRAME;
      }
      return false;
    };
    if (!(await fast(0.25))) return false;
    if (await fast(this.dots)) return true;
    if (this.dots === 1) return false;
    this.dots = 1;
    return fast(1);
  }

  private clock(): number { return (this.options.clock ?? performance).now(); }

  /** The still picture is the room from now on. It can do everything, only flat. */
  private stay(why: string): void {
    this.why = why;
    this.still.stay();
  }

  private readonly open = async (canvas: HTMLCanvasElement): Promise<SceneStage> => {
    const [{ openScene }, pictures] = await Promise.all([import('./scene.ts'), this.still.pictures(this.places().frame)]);
    return openScene(canvas, `${this.options.base ?? import.meta.env.BASE_URL + 'room/'}room.glb`, pictures, this.options.evenIfSlow);
  };

  /** Back to the still picture. It shows the same state, so nothing is lost. */
  private dropScene(why: string | null): void {
    const { scene, canvas } = this;
    if (!scene) return;
    this.scene = undefined;
    this.canvas = undefined;
    this.why = why;
    this.root.dataset.mode = 'still';
    canvas?.remove();
    scene.dispose();
    if (this.gone) return;
    if (why) this.stay(why);
    this.motion.redraw();
  }

  private draw(): void {
    this.draws += 1;
    const d = this.dials;
    if (this.scene) {
      this.watchSpeed();
      this.scene?.draw(d);
    }
    const live = this.scene !== undefined;
    if (!live) this.still.draw(d);
    // the hands, the labels and the lights go with their things
    const T = PLACES.things;
    this.flat.follow(d.view, live ? d.disks.map((up, i) => (up * 0.12 * PLACES.camera.focal) / (T.diskDistance + i * T.diskStep)) : [], !live);
    if (this.lastView !== d.view) {
      this.lastView = d.view;
      this.options.onPlaces?.(this.places());
    }
  }

  /** Too slow for this machine: first fewer dots, then the still picture. */
  private watchSpeed(): void {
    const found = this.speed.picture(this.clock(), this.motion.moving);
    if (found === 'fine' || this.options.evenIfSlow) return;
    if (found === 'slow' && this.dots > 1) {
      this.dots = 1;
      this.scene?.resize(this.places().frame, 1);
      return;
    }
    tooSlow.remember();
    this.dropScene(TOO_SLOW);
  }
}
