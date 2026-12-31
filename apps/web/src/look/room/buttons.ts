// Every thing in the room is also a normal button. The page lays these over the picture, so the
// room works with a mouse, a finger, a keyboard and a screen reader, with 3D or without.
import type { Places } from './camera.ts';
import { PLACES, onPage, type Box } from './places.ts';
import type { RoomAction, RoomState } from './state.ts';

export interface RoomButton {
  action: RoomAction;
  /** Plain name for the button. */
  name: string;
  /** What is true now, for screen readers and for a small line under the pointer. */
  detail: string;
  /** Where it lies on the page: the part of it inside the window. */
  box: Box;
  /** False when the window cuts it off. Then offer it in a menu only. */
  inView: boolean;
  /** Set for things that are on or off. */
  pressed?: boolean;
}

/** A smaller piece than this is no good to touch. */
const SMALLEST = 24;

const papers = (n: number) => (n === 0 ? 'No paper on it yet' : n === 1 ? '1 paper on it' : `${n} papers on it`);

/** In the order of the Tab key: first the screen, then the desk from left to right. */
export function roomButtons(state: RoomState, at: Places): RoomButton[] {
  const list: Omit<RoomButton, 'inView'>[] = [];
  const dark = state.cut;
  list.push({ box: at.glass, action: 'sit-down', name: 'Sit down at the old computer', detail: state.power === 'on' ? 'Opens the office desktop' : state.power === 'starting' ? 'The old computer is starting' : 'The old computer is off' });
  list.push({ box: at.cat, action: 'cat', name: 'Shop cat', detail: dark ? 'Awake. The monitor went dark' : 'Asleep on the warm monitor' });
  list.push({ box: at.lamp, action: 'night', name: 'Desk lamp', detail: dark ? 'No power' : state.night ? 'Off' : 'On', pressed: !state.night && !dark });
  PLACES.things.diskLabels.forEach((spot, i) => {
    const disk = state.disks[i];
    if (!disk) return;
    const used = disk.id === state.program;
    list.push({ box: onPage(spot, at.frame), action: `disk:${i}`, name: `Disk: ${disk.country} ${disk.year}`, detail: used ? 'In the machine now' : 'Use this program', pressed: used });
  });
  list.push({ box: at.strip, action: 'power', name: 'Power strip', detail: dark ? 'Off' : 'On. Cut the power to test it', pressed: !dark });
  list.push({ box: at.drawer, action: 'drawer', name: 'Drawer of old copies', detail: state.drawer === 'open' ? 'Open' : 'Closed', pressed: state.drawer === 'open' });
  list.push({ box: at.printer, action: 'receipt', name: 'Printer', detail: state.printed.length ? 'Shows the last receipt' : 'Nothing printed yet' });
  list.push({ box: at.spike, action: 'papers', name: 'Paper spike', detail: papers(state.papers) });
  list.push({ box: at.bell, action: 'bell', name: 'Counter bell', detail: 'Rings' });
  list.push({ box: at.clock, action: 'clock', name: 'Clock', detail: 'Your own time' });
  return list.map((b) => {
    // only the part inside the window can be touched
    const x = Math.max(0, b.box.x);
    const y = Math.max(0, b.box.y);
    const width = Math.min(at.frame.width, b.box.x + b.box.width) - x;
    const height = Math.min(at.frame.height, b.box.y + b.box.height) - y;
    const inView = width >= SMALLEST && height >= SMALLEST;
    return { ...b, box: inView ? { x, y, width, height } : b.box, inView };
  });
}
