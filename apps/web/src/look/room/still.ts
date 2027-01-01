// The picture everybody sees first. It is also the whole room wherever 3D is missing, slow or not
// wanted: it follows the night, the light, the power and the move to the screen, only flat.
import { viewAt } from './camera.ts';
import { keyNumber } from './keys.ts';
import type { Dials, Stage } from './moves.ts';
import { PICTURE, PLACES, TWO_SCREENS_FROM, type Box, type Frame } from './places.ts';

const WIDTHS = [2240, 3360, 4480];
type Light = 'day' | 'night';
type Kind = 'avif' | 'webp';

/** The width of the whole picture on the page, for the browser to choose a file before any script. */
const SIZES = '(min-width: 3840px) and (min-height: 2316px) 6720px, (min-width: 2560px) and (min-height: 1544px) 4480px, (min-width: 1920px) and (min-height: 1158px) 3360px, 2240px';

export const stillFile = (base: string, light: Light, width: number | 'phone', kind: Kind) => `${base}room-${light}-${width}.${kind}`;

/** Put this in the page itself, so that the room is there before any script. */
export function stillHtml(base = (import.meta.env?.BASE_URL ?? '/') + 'room/', light: Light = 'day'): string {
  const set = (kind: Kind) => WIDTHS.map((w) => `${stillFile(base, light, w, kind)} ${w}w`).join(', ');
  return `<picture class="backroom-still" data-light="${light}">`
    + `<source media="(max-width: 767.98px)" type="image/avif" srcset="${stillFile(base, light, 'phone', 'avif')}">`
    + `<source media="(max-width: 767.98px)" type="image/webp" srcset="${stillFile(base, light, 'phone', 'webp')}">`
    + `<source type="image/avif" srcset="${set('avif')}" sizes="${SIZES}">`
    + `<img src="${stillFile(base, light, 2240, 'webp')}" srcset="${set('webp')}" sizes="${SIZES}" alt="" decoding="async" fetchpriority="${light === 'day' ? 'high' : 'low'}">`
    + '</picture>';
}

/** What goes inside the element with class "backroom". */
export const roomHtml = (base = (import.meta.env?.BASE_URL ?? '/') + 'room/', light: Light = 'day') => `<div class="backroom-stage"><div class="backroom-picture">${stillHtml(base, light)}</div></div>`;

/** The pictures the 3D room throws on its shapes: the part of the still that a window shows, and the glow. */
export interface Pictures {
  day: ImageBitmap;
  night: ImageBitmap;
  glow: ImageBitmap;
  /** Papers and the cat awake, one beside the other. BITS says where. */
  bits: ImageBitmap;
  /** Which part of the whole picture day and night hold, from 0 to 1. */
  part: Box;
}

const share = (el: HTMLElement, b: Box) => {
  const of = (v: number, all: number) => `${(v / all) * 100}%`;
  Object.assign(el.style, { left: of(b.x - PICTURE.x, PICTURE.width), top: of(b.y - PICTURE.y, PICTURE.height), width: of(b.width, PICTURE.width), height: of(b.height, PICTURE.height) });
};

interface Bit { at: readonly number[]; sheet: readonly number[] }
export const BITS = PLACES.things.bits;
/** The picture of the spike with n papers on it, by day (row 0) or by night (row 1). */
export const spikeBit = (n: number, row: number): Bit => ({ at: BITS.spike.at, sheet: [BITS.spike.sheet[0]! + Math.max(0, n - 1) * BITS.spike.at[2]!, BITS.spike.sheet[1]! + row * BITS.spike.at[3]!] });

export class StillStage implements Stage {
  readonly stage: HTMLElement;
  private readonly box: HTMLElement;
  private readonly bits = new Map<string, HTMLElement>();
  private readonly pressed = new Map<number, HTMLElement>();
  private frame: Frame | undefined;

  constructor(root: HTMLElement, private readonly base: string, first: Light) {
    if (!root.querySelector('.backroom-picture')) root.insertAdjacentHTML('afterbegin', roomHtml(base, first));
    this.stage = root.querySelector<HTMLElement>('.backroom-stage')!;
    this.box = root.querySelector<HTMLElement>('.backroom-picture')!;
    for (const old of this.box.querySelectorAll('.backroom-bit, .backroom-key')) old.remove();
  }

  private picture(light: Light): HTMLElement | null { return this.box.querySelector(`.backroom-still[data-light="${light}"]`); }

  /** Loads a picture that is not there yet: day first, so that night lies over it. */
  private need(light: Light): HTMLElement {
    const have = this.picture(light);
    if (have) return have;
    this.box.insertAdjacentHTML('afterbegin', stillHtml(this.base, light));
    const day = this.picture('day');
    const night = this.picture('night');
    if (day && night) day.after(night);
    // 3D asks for the night picture too. It lies over the day, so it stays unseen until draw() says how dark it is.
    if (day && light === 'night') night!.style.opacity = '0';
    return this.picture(light)!;
  }

  private glow(): HTMLImageElement {
    const have = this.box.querySelector<HTMLImageElement>('.backroom-glow img');
    if (have) return have;
    this.box.insertAdjacentHTML('beforeend', `<picture class="backroom-still backroom-glow"><source type="image/avif" srcset="${this.base}room-glow.avif"><img src="${this.base}room-glow.webp" alt="" decoding="async"></picture>`);
    const img = this.box.querySelector<HTMLImageElement>('.backroom-glow img')!;
    img.parentElement!.style.opacity = '0';
    return img;
  }

  resize(frame: Frame): void { this.frame = frame; }

  draw(d: Dials): void {
    if (d.lamp > 0) this.need('day');
    if (d.lamp < 1) this.need('night');
    const night = this.picture('night');
    if (night) night.style.opacity = this.picture('day') ? String(1 - d.lamp) : '1';
    if (d.light > 0 || this.box.querySelector('.backroom-glow')) this.glow().parentElement!.style.opacity = String(d.light);
    this.papers(d);
    // the switch and the note were pictured by night, so they never lie on the lit room
    this.bit('rocker', BITS.rocker, Math.min(1 - d.rocker, 1 - d.lamp));
    this.bit('note', BITS.note, d.note > 0.5 ? 1 - d.lamp : 0);
    this.bit('cat-day', BITS.catDay, d.eyes > 0.5 && d.lamp > 0 ? 1 : 0);
    this.bit('cat', BITS.cat, d.eyes > 0.5 ? 1 - d.lamp : 0);
    this.keys(d.keys);
    const f = this.frame;
    if (!f) return;
    if (d.view === 0) {
      this.box.style.transform = '';
      return;
    }
    const v = viewAt(f, d.view);
    const k = f.width / v.width;
    const at = (p: number, rest: number, now: number) => (p - now) * k - (p - rest) * f.scale;
    this.box.style.transform = `translate(${at(PICTURE.x, f.left, v.x)}px, ${at(PICTURE.y, f.top, v.y)}px) scale(${k / f.scale})`;
  }

  /** One paper more or less: the picture of the spike with just that many. */
  private papers(d: Dials): void {
    const n = Math.min(BITS.count, d.papers.filter((p) => p > 0.5).length);
    this.bit('papers-day', spikeBit(n, 0), n > 0 && d.lamp > 0 ? 1 : 0);
    this.bit('papers-night', spikeBit(n, 1), n > 0 ? 1 - d.lamp : 0);
  }

  /** Lays a small picture over its place, or takes it away. */
  private bit(name: string, bit: Bit, much: number): void {
    let el = this.bits.get(name);
    if (much <= 0) {
      el?.remove();
      this.bits.delete(name);
      return;
    }
    if (!el) {
      el = this.box.ownerDocument.createElement('div');
      el.className = 'backroom-bit';
      el.dataset.bit = name;
      el.style.backgroundImage = `url("${this.base}room-bits.webp")`;
      const [x, y, width, height] = bit.at as [number, number, number, number];
      share(el, { x, y, width, height });
      el.style.backgroundSize = `${(BITS.width / width) * 100}% ${(BITS.height / height) * 100}%`;
      const glow = this.box.querySelector('.backroom-glow');
      if (glow) glow.before(el); else this.box.append(el);
      this.bits.set(name, el);
    }
    el.style.backgroundPosition = `${(bit.sheet[0]! / (BITS.width - bit.at[2]!)) * 100}% ${(bit.sheet[1]! / (BITS.height - bit.at[3]!)) * 100}%`;
    el.style.opacity = String(much);
  }

  /** The room stays flat, so get the small pictures before they are needed. */
  stay(): void { new Image().src = `${this.base}room-bits.webp`; }

  /** A flat key cannot go down, so it only gets darker while it is pressed. */
  private keys(down: readonly number[]): void {
    for (const [name, b] of Object.entries(PLACES.things.keys)) {
      const n = keyNumber(name);
      const much = down[n] ?? 0;
      let el = this.pressed.get(n);
      if (!el && much > 0) {
        el = this.box.ownerDocument.createElement('div');
        el.className = 'backroom-key';
        share(el, b);
        this.box.append(el);
        this.pressed.set(n, el);
      }
      if (!el) continue;
      if (much > 0) el.style.opacity = String(much);
      else {
        el.remove();
        this.pressed.delete(n);
      }
    }
  }

  /** The very files on the screen, cut to the window, so there is no second download and no wasted memory. */
  async pictures(frame: Frame): Promise<Pictures> {
    const file = async (address: string) => {
      const answer = await fetch(address, { cache: 'force-cache' });
      if (!answer.ok) throw new Error(`a picture of the room did not load (${answer.status})`);
      return answer.blob();
    };
    const load = async (img: HTMLImageElement, part?: Box) => {
      await img.decode();
      const whole = await createImageBitmap(await file(img.currentSrc));
      if (!part) return whole;
      const x = Math.floor(part.x * whole.width);
      const y = Math.floor(part.y * whole.height);
      const w = Math.min(whole.width - x, Math.ceil((part.x + part.width) * whole.width) - x);
      const h = Math.min(whole.height - y, Math.ceil((part.y + part.height) * whole.height) - y);
      const cut = await createImageBitmap(whole, x, y, w, h);
      cuts.push({ x: x / whole.width, y: y / whole.height, width: w / whole.width, height: h / whole.height });
      whole.close();
      return cut;
    };
    const cuts: Box[] = [];
    const img = (light: Light) => this.need(light).querySelector('img')!;
    const part = partOf(frame);
    const [day, night, glow, bits] = await Promise.all([load(img('day'), part), load(img('night'), part), load(this.glow()), file(`${this.base}room-bits.webp`).then((b) => createImageBitmap(b))]);
    return { day, night, glow, bits, part: cuts[0]! };
  }
}

/** The part of the picture that a window shows, from 0 to 1. */
export function partOf(f: Frame): Box {
  const x = Math.max(0, (f.left - PICTURE.x) / PICTURE.width);
  const y = Math.max(0, (f.top - PICTURE.y) / PICTURE.height);
  return { x, y, width: Math.min(1 - x, f.width / f.scale / PICTURE.width), height: Math.min(1 - y, f.height / f.scale / PICTURE.height) };
}

/** 3D is for windows with both screens. Smaller ones keep the still, as the design says. */
export const wants3d = (width: number) => width >= TWO_SCREENS_FROM;
