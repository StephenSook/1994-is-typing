// Is this computer fast enough for the room in 3D? A click must be answered at once, so slow drawing ends after about a second.

/** Longer than this for one picture is slow. A screen that saves power shows one each 33 ms, and that is still fine. */
export const SLOW_FRAME = 40;
/** One picture says no more than this, so a single hitch is not a slow computer. Two such pictures in a row are. */
const MOST = 500;
/** Nobody draws for so long. The computer slept, or its lid was shut. One that is this slow never gets past the first try. */
const SLEPT = 3000;
/** This much time lost to slow pictures is enough. Counting time and not pictures finds the slowest computers first. */
const ENOUGH = 700;
/** So slow that fewer dots would not help. */
const HOPELESS = 150;

/** Adds up the time that slow pictures take while something moves. */
export class SpeedWatch {
  private last = 0;
  private lost = 0;
  private worst = 0;

  /** Say it at each picture. `moving` = another one follows at once. */
  picture(now: number, moving: boolean): 'fine' | 'slow' | 'hopeless' {
    // After a rest there is nothing to compare with.
    const took = this.last ? now - this.last : 0;
    this.last = moving ? now : 0;
    if (took > SLEPT) return 'fine';
    if (took <= SLOW_FRAME) {
      this.lost = Math.max(0, this.lost - took);
      if (!this.lost) this.worst = 0;
      return 'fine';
    }
    this.lost += Math.min(took, MOST);
    if (this.lost < ENOUGH) { this.worst = took; return 'fine'; }
    const hopeless = Math.min(took, this.worst || took) > HOPELESS;
    this.again();
    return hopeless ? 'hopeless' : 'slow';
  }

  /** Nothing before this moment counts. */
  again(): void { this.last = 0; this.lost = 0; this.worst = 0; }
}

const NO_CHIP = /swiftshader|llvmpipe|softpipe|software|basic render/i;
export const isSoftware = (name: string): boolean => NO_CHIP.test(name);

/**
 * True when the browser says that the processor draws, and not a graphics chip. Browsers give such a 3D context even to
 * a page that asked for a fast one, so the page has to look at the name. A browser that hides it says nothing here.
 */
export function drawsWithoutChip(canvas = document.createElement('canvas')): boolean {
  const gl = canvas.getContext('webgl2');
  // On Pages use the still room immediately when the browser has no WebGL.
  if (!gl) return import.meta.env.MODE === 'pages';
  const more = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return isSoftware(name);
}

const KEY = '1994:room';
let known = false;
/** What was found out once holds until the tab is closed, also after a reload. */
export const tooSlow = {
  get: (): boolean => {
    try { return known || sessionStorage.getItem(KEY) === 'still'; } catch { return known; }
  },
  remember(): void {
    known = true;
    try { sessionStorage.setItem(KEY, 'still'); } catch { /* It holds for this page. */ }
  },
  forget(): void {
    known = false;
    try { sessionStorage.removeItem(KEY); } catch { /* nothing was kept */ }
  },
};
