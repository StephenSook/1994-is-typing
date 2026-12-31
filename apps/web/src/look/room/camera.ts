// The page is a window on the plane of the monitor's glass, and the eye stands behind it. When the
// eye moves, the window moves with it, and the lens is bent to fit. So the glass stays an exact
// upright rectangle in every frame, and the page can keep a real, sharp screen on it all the way.
import { CAMERA, PICTURE, PLACES, TWO_SCREENS_FROM, frameFor, letterStep, type Box, type Frame, type Screen } from './places.ts';

/** Same directions as art/view.py: x right, y away from us, z up. One unit is 10 cm. */
export type Point = readonly [x: number, y: number, z: number];

/** `x` to `height` are the window on the plane of the glass, in points of the still picture. */
export interface View { eye: Point; x: number; y: number; width: number; height: number }

const UNIT = CAMERA.focal / CAMERA.glassDistance;
const EYE = CAMERA.eye as unknown as Point;
const G = PLACES.glass;

export function restView(f: Frame): View {
  return { eye: EYE, x: f.left, y: f.top, width: f.width / f.scale, height: f.height / f.scale };
}

/** Right in front of the glass. art/bake.py measures the light for this eye too. */
export function closeView(f: Frame): View {
  const cx = G.x + G.width / 2;
  const cy = G.y + G.height / 2;
  // close enough that the letters take their next whole step on most screens
  const k = Math.min((f.width * 0.97) / G.width, (f.height * 0.985) / G.height);
  const width = f.width / k;
  const height = f.height / k;
  const bottom = PICTURE.y + PICTURE.height - height;
  return {
    eye: [(cx - CAMERA.axisX) / UNIT, -7, EYE[2] - (cy - CAMERA.axisY) / UNIT],
    x: cx - width / 2,
    y: height < PICTURE.height ? Math.min(Math.max(cy - height / 2, PICTURE.y), bottom) : cy - height / 2,
    width,
    height,
  };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** t = 0 is the desk, t = 1 is the screen. */
export function viewAt(f: Frame, t: number): View {
  const a = restView(f);
  if (t === 0) return a;
  const b = closeView(f);
  return {
    eye: [mix(a.eye[0], b.eye[0], t), mix(a.eye[1], b.eye[1], t), mix(a.eye[2], b.eye[2], t)],
    x: mix(a.x, b.x, t),
    y: mix(a.y, b.y, t),
    width: mix(a.width, b.width, t),
    height: mix(a.height, b.height, t),
  };
}

/** Edges of the lens, one unit in front of the eye. */
export function lens(v: View): { left: number; right: number; top: number; bottom: number } {
  const far = -v.eye[1];
  const x = (p: number) => ((p - CAMERA.axisX) / UNIT - v.eye[0]) / far;
  const z = (p: number) => (EYE[2] - (p - CAMERA.axisY) / UNIT - v.eye[2]) / far;
  return { left: x(v.x), right: x(v.x + v.width), top: z(v.y), bottom: z(v.y + v.height) };
}

/**
 * Where a flat thing that faces us is now. `box` is its place on the still picture and `distance`
 * how far it stood from the first eye. Null when the eye has gone past it.
 */
export function seenFrom(box: Box, distance: number, v: View, f: Frame): Box | null {
  const away = EYE[1] + distance - v.eye[1];
  if (away < 0.4) return null;
  const size = distance / CAMERA.focal;
  const grow = -v.eye[1] / away;
  const page = f.width / v.width;
  const x = EYE[0] + (box.x - CAMERA.axisX) * size;
  const z = EYE[2] - (box.y - CAMERA.axisY) * size;
  const onGlassX = CAMERA.axisX + (v.eye[0] + (x - v.eye[0]) * grow) * UNIT;
  const onGlassY = CAMERA.axisY + (EYE[2] - (v.eye[2] + (z - v.eye[2]) * grow)) * UNIT;
  const k = size * grow * UNIT * page;
  return { x: (onGlassX - v.x) * page, y: (onGlassY - v.y) * page, width: box.width * k, height: box.height * k };
}

/** Every place the page needs, in CSS pixels of a window of this size. */
export interface Places {
  frame: Frame;
  /** 0 at the desk, 1 in front of the glass. */
  view: number;
  /** The whole glass. */
  glass: Screen;
  /** 80 x 25 letters in the middle of the glass, on whole pixels. `step` 1 is letters of 8 x 16. */
  program: Box & { step: number };
  /** The page of the phone, without its frame. Null when the eye has moved past the phone. */
  phone: Screen | null;
  /** False when the window is too narrow for both screens. Then put the form under the monitor. */
  twoScreens: boolean;
  /** Free part of the printer paper above the monitor, for the name and one line. */
  name: Box;
  /** Under the glass, for the four taped buttons. */
  tapes: Box;
  note: Box;
  cat: Box;
  monitorLight: Box;
  machineLight: Box;
  diskLight: Box;
  spike: Box;
  lamp: Box;
  strip: Box;
  drawer: Box;
  bell: Box;
  clock: Box;
  printer: Box;
  /** The top of every key, by the name of the key. keyFor() finds the name for a letter. */
  keys: Record<string, Box>;
}

type Far = Box & { distance: number };
const T = PLACES.things;
const PAPER_DISTANCE = 17.6;
const CHIN_DISTANCE = 15.8;

/** All places. `t` is how far the eye has leaned in, 0 to 1. The numbers change only with these three. */
export function placesFor(width: number, height: number, t = 0): Places {
  const frame = frameFor(width, height);
  const v = viewAt(frame, t);
  const nowhere: Box = { x: -9999, y: -9999, width: 0, height: 0 };
  const put = (b: Box, distance: number): Box => seenFrom(b, distance, v, frame) ?? nowhere;
  const thing = (b: Far) => put(b, b.distance);
  const screen = (s: Screen, distance: number): Screen | null => {
    const b = seenFrom(s, distance, v, frame);
    return b && { ...b, radius: (s.radius * b.width) / s.width };
  };
  const glass = screen(PLACES.glass, CAMERA.glassDistance)!;
  const step = letterStep(glass.width, glass.height);
  return {
    frame,
    view: t,
    glass,
    program: { step, width: 640 * step, height: 400 * step, x: Math.round(glass.x + (glass.width - 640 * step) / 2), y: Math.round(glass.y + (glass.height - 400 * step) / 2) },
    phone: screen(PLACES.phone, CAMERA.phoneDistance),
    twoScreens: width >= TWO_SCREENS_FROM,
    name: put(PLACES.name, PAPER_DISTANCE),
    tapes: put(PLACES.tapes, CHIN_DISTANCE),
    note: thing(T.note),
    cat: thing(T.cat),
    monitorLight: thing(T.monitorLight),
    machineLight: thing(T.machineLight),
    diskLight: thing(T.diskLight),
    spike: thing(T.spike),
    lamp: thing(T.lamp),
    strip: thing(T.strip),
    drawer: thing(T.drawer),
    bell: thing(T.bell),
    clock: thing(T.clock),
    printer: thing(T.printer),
    keys: Object.fromEntries(Object.entries(T.keys).map(([name, b]) => [name, thing(b)])),
  };
}
