// What the room is told, and what it tells back. The room never makes up a number:
// everything it shows comes in through RoomState.

export interface Disk {
  id: string;
  /** Written on the label by hand. */
  country: string;
  year: string;
}

export interface RoomState {
  /** The real machine. 'on' only while it is confirmed running. The small lights show it. */
  power: 'on' | 'starting' | 'stopped';
  /** The visitor cut the power on purpose: the lamp goes out, the note drops, the cat wakes. */
  cut: boolean;
  night: boolean;
  /** The old screen's light on the desk, from 0 to 1. */
  light: number;
  /** Papers on the spike, one for each entry in the line. The spike holds 8, and from 5 on the pile leans. */
  papers: number;
  /** 'desk' shows the room. 'screen' is the same room from right in front of the glass. */
  view: 'desk' | 'screen';
  drawer: 'open' | 'closed';
  /** Lines that came out of the printer so far. */
  printed: readonly string[];
  /** Up to five tested programs for the rack. A missing one keeps an empty label. */
  disks: readonly Disk[];
  /** The id of the disk in use. It stands a little higher. */
  program: string | null;
}

export const AT_REST: RoomState = {
  power: 'on',
  cut: false,
  night: false,
  light: 0,
  papers: 0,
  view: 'desk',
  drawer: 'closed',
  printed: [],
  disks: [],
  program: null,
};

/** Moments another module can put a sound to. Each is sent when the thing is seen to happen. */
export type RoomEvent =
  | { type: 'night'; on: boolean }
  | { type: 'cut'; on: boolean }
  | { type: 'power'; power: RoomState['power'] }
  | { type: 'note-falls' }
  | { type: 'key'; key: string }
  | { type: 'disk-reads' }
  | { type: 'paper-lands'; count: number }
  | { type: 'paper-leaves'; count: number }
  | { type: 'printer-line'; line: number }
  | { type: 'drawer'; open: boolean }
  | { type: 'bell'; rings: number }
  | { type: 'disk'; id: string | null }
  | { type: 'cat-purrs' }
  | { type: 'cat-stops' }
  | { type: 'cat-wakes' }
  | { type: 'cat-sleeps' }
  | { type: 'view'; view: 'desk' | 'screen'; done: boolean };

export type RoomListener = (event: RoomEvent) => void;

/** Things a visitor can ask for. The page decides what is true and sends the new state back. */
export type RoomAction = 'sit-down' | 'cat' | 'night' | 'power' | 'papers' | 'receipt' | 'drawer' | 'bell' | 'clock' | `disk:${number}`;
