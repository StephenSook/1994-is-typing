// Where everything lies on the page. The numbers come from the camera of art/room.py, which
// writes places.data.json here and the same file for the public folder. The rule in frameFor()
// is the same as frame() in art/view.py, and a test compares the two.
//
// Places are counted in points: page pixels at scale 1, from the top left of a 1440 x 900 window.
import data from './places.data.json' with { type: 'json' };

export interface Box { x: number; y: number; width: number; height: number }
export interface Screen extends Box { radius: number }
/** How the picture lies in a window: its scale, and the point at the window's top left. */
export interface Frame { scale: number; left: number; top: number; width: number; height: number }

export const PICTURE = data.picture;
export const CAMERA = data.camera;
export const PLACES = data;

/** Letters of 8 x 16, 12 x 24, 16 x 32 and 24 x 48. The room grows in these steps, so a letter is never 10.7 wide. */
const STEPS = [3, 2, 1.5, 1];
const NEEDS = { width: 1280, height: 772 };
/** Under this width there is room for one screen only. The form goes under the monitor. */
export const TWO_SCREENS_FROM = 1100;

/** Under this width a window gets the cut for phones: name, cat, whole monitor and keys. Give the room a box of this shape. */
export const PHONE_UNTIL = 768;
export const PHONE_CUT: Box = { x: 124, y: 0, width: 760, height: 870 };

const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), high);

export function frameFor(width: number, height: number): Frame {
  if (width < PHONE_UNTIL) return { scale: width / PHONE_CUT.width, left: PHONE_CUT.x, top: PHONE_CUT.y, width, height };
  const step = STEPS.find((k) => width / k >= NEEDS.width && height / k >= NEEDS.height);
  const scale = Math.max(step ?? clamp(Math.min(height / NEEDS.height, width / 1120), 0.945, 1), width / PICTURE.width, height / PICTURE.height);
  const w = width / scale;
  const h = height / scale;
  let left: number;
  let top: number;
  if (width < TWO_SCREENS_FROM) {
    left = data.glass.x + data.glass.width / 2 - w / 2;
    top = clamp(data.glass.y + data.glass.height / 2 - h / 2, PICTURE.y, 10);
  } else {
    // both screens in the middle, but never lose the spike on the right
    left = clamp(Math.max(702 - w / 2, 1404 - w), PICTURE.x, 140);
    top = clamp(447 - h / 2, PICTURE.y, 10);
  }
  left = Math.min(left, PICTURE.x + PICTURE.width - w);
  top = Math.min(top, PICTURE.y + PICTURE.height - h);
  // on whole page pixels, so letters on the glass stay sharp
  return { scale, left: Math.round(left * scale) / scale, top: Math.round(top * scale) / scale, width, height };
}

export function onPage(box: Box, f: Frame): Box {
  return { x: (box.x - f.left) * f.scale, y: (box.y - f.top) * f.scale, width: box.width * f.scale, height: box.height * f.scale };
}

/** The biggest whole letter step for 80 x 25 letters that fits in a box. */
export function letterStep(width: number, height: number): number {
  return STEPS.find((k) => 640 * k <= width + 0.01 && 400 * k <= height + 0.01) ?? Math.min(width / 640, height / 400);
}
