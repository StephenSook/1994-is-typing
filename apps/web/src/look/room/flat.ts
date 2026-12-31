// The flat layer over the picture: the hands of the clock, the writing on the disks and the small
// lights of the machines. It changes once a minute or when the state does, so the room can rest.
import { seenFrom, viewAt } from './camera.ts';
import { inkWidth, write } from './ink.ts';
import { PLACES, onPage, type Box, type Frame } from './places.ts';
import type { Disk, RoomState } from './state.ts';

const T = PLACES.things;
const FACE = T.clockFace;
const FACE_BOX: Box = { x: FACE.x - FACE.radius, y: FACE.y - FACE.radius, width: FACE.radius * 2, height: FACE.radius * 2 };
const LABELS = T.diskLabels as Box[];
// The printer's own light is behind the phone, so nobody sees it.
const LIGHTS = ['monitorLight', 'machineLight', 'keyLight', 'diskLight'] as const;
const INK = '#1b2036';

function hand(c: CanvasRenderingContext2D, turn: number, back: number, long: number, wide: number, colour: string): void {
  c.save();
  c.rotate(turn * Math.PI * 2);
  c.strokeStyle = colour;
  c.lineWidth = wide;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(0, back);
  c.lineTo(0, -long);
  c.stroke();
  c.restore();
}

/** Clock hands on a square canvas, for the visitor's own time. */
export function drawClock(canvas: HTMLCanvasElement, when: Date, side: number, dots: number): void {
  const px = Math.max(1, Math.round(side * dots));
  if (canvas.width !== px) canvas.width = canvas.height = px;
  const c = canvas.getContext('2d');
  if (!c) return;
  const r = px / 2;
  c.clearRect(0, 0, px, px);
  c.save();
  c.translate(r, r);
  const minutes = when.getMinutes();
  const hours = (when.getHours() % 12) + minutes / 60;
  c.shadowColor = 'rgba(40, 24, 8, .45)';
  c.shadowBlur = r * 0.05;
  c.shadowOffsetY = r * 0.05;
  hand(c, hours / 12, r * 0.12, r * 0.46, r * 0.085, '#1d1a1c');
  hand(c, minutes / 60, r * 0.14, r * 0.7, r * 0.055, '#1d1a1c');
  c.fillStyle = '#7a4a1e';
  c.beginPath();
  c.arc(0, 0, r * 0.07, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** Country and year, by hand, in the head of a label. */
export function drawLabel(canvas: HTMLCanvasElement, disk: Disk, box: Box, whole: boolean, dots: number): void {
  const w = Math.max(1, Math.round(box.width * dots));
  const h = Math.max(1, Math.round(box.height * dots));
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  if (!c) return;
  c.strokeStyle = INK;
  c.globalAlpha = 0.92;
  const line = `${disk.country} ${disk.year}`;
  const room = w * 0.92;
  if (whole) {
    // the front disk shows its whole label: country above, year below
    const a = Math.min(h * 0.2, room / inkWidth(disk.country, 1));
    write(c, disk.country, w * 0.05, h * 0.38, a, a * 0.17);
    write(c, disk.year, w * 0.05, h * 0.73, h * 0.2, h * 0.034);
  } else {
    const size = Math.min(h * 0.46, room / inkWidth(line, 1));
    write(c, line, w * 0.04, h * 0.86, size, size * 0.17);
  }
}

export class FlatLayer {
  readonly root: HTMLDivElement;
  private readonly clock: HTMLCanvasElement;
  private readonly labels: HTMLCanvasElement[];
  private readonly lights = new Map<string, HTMLElement>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private frame: Frame | undefined;
  private disks: readonly Disk[] = [];

  constructor(private readonly doc: Document, private readonly now: () => Date = () => new Date()) {
    this.root = doc.createElement('div');
    this.root.className = 'backroom-flat';
    this.root.setAttribute('aria-hidden', 'true');
    const layer = () => {
      const c = doc.createElement('canvas');
      this.root.append(c);
      return c;
    };
    this.clock = layer();
    this.labels = LABELS.map(layer);
    for (const name of LIGHTS) this.addLight(name);
  }

  private addLight(name: string): HTMLElement {
    const el = this.doc.createElement('i');
    el.className = 'backroom-light';
    el.dataset.light = name;
    this.lights.get(name)?.remove();
    this.lights.set(name, el);
    this.root.append(el);
    return el;
  }

  start(): void {
    this.drawClock();
    const wait = 60_000 - (this.now().getTime() % 60_000) + 20;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.start(), wait);
  }

  stop(): void { clearTimeout(this.timer); }

  /** The small lights tell the truth about the machine. */
  power(s: RoomState): void {
    const has = !s.cut && s.power !== 'stopped';
    for (const name of ['monitorLight', 'machineLight', 'keyLight']) {
      const el = this.lights.get(name)!;
      if (!has) delete el.dataset.on;
      else el.dataset.on = s.power === 'starting' && name === 'monitorLight' ? 'wait' : 'on';
    }
  }

  /** The disk light blinks once for each real read. */
  read(): void {
    const old = this.lights.get('diskLight')!;
    const el = this.addLight('diskLight');
    el.style.cssText = old.style.cssText;
    el.dataset.on = 'read';
  }

  resize(frame: Frame): void {
    this.frame = frame;
    this.follow(0, []);
    this.drawClock();
    this.drawDisks(this.disks);
  }

  /** Puts each piece where its thing is now. `lift` is how far each disk was pulled up, in points. `flat`: the picture only grows, with no depth. */
  follow(view: number, lift: readonly number[], flat = false): void {
    const f = this.frame;
    if (!f) return;
    const v = viewAt(f, view);
    const k = f.width / v.width;
    const where = (b: Box, distance: number): Box | null => (flat ? { x: (b.x - v.x) * k, y: (b.y - v.y) * k, width: b.width * k, height: b.height * k } : seenFrom(b, distance, v, f));
    const put = (el: HTMLElement, box: Box, distance: number) => {
      const rest = onPage(box, f);
      const at = where(box, distance);
      el.style.visibility = at ? '' : 'hidden';
      if (!at) return;
      el.style.width = `${rest.width}px`;
      el.style.height = `${rest.height}px`;
      el.style.transformOrigin = '0 0';
      el.style.transform = `translate(${at.x}px, ${at.y}px) scale(${at.width / rest.width})`;
    };
    put(this.clock, FACE_BOX, T.clockDistance);
    this.labels.forEach((c, i) => {
      const box = LABELS[i]!;
      put(c, { ...box, y: box.y - (lift[i] ?? 0) }, T.diskDistance + i * T.diskStep);
    });
    for (const [name, el] of this.lights) {
      const b = T[name as (typeof LIGHTS)[number]];
      put(el, b, b.distance);
    }
  }

  drawDisks(disks: readonly Disk[]): void {
    this.disks = disks;
    const f = this.frame;
    if (!f) return;
    this.labels.forEach((c, i) => {
      const disk = disks[i];
      if (disk) drawLabel(c, disk, onPage(LABELS[i]!, f), i === 0, this.dots());
      else c.width = c.height = 1;
    });
  }

  private drawClock(): void {
    if (this.frame) drawClock(this.clock, this.now(), FACE_BOX.width * this.frame.scale, this.dots());
  }

  private dots(): number { return Math.min(3, globalThis.devicePixelRatio || 1); }
}
