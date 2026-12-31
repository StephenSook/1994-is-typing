import type { BoxRule, JobInSnapshot, LiveEvent, Power, ReceiptView } from '@1994/contract';

type EventOf<T> = Extract<LiveEvent, { t: T }>;

/** One picture of the old program: a letter byte and a colour byte for each cell. */
export interface OldPicture {
  rows: number;
  cols: 80;
  frame: number;
  cells: Uint8Array;
  colours: Uint8Array;
  cursor: readonly [number, number];
}

/** Where a box is on the old screen: row, column, length. Counted from 0. */
export type BoxAt = BoxRule['at'];

/** Phase of one box, as the machine reports it. */
export type BoxPhase = EventOf<'box'>['phase'];

/** What is known about the machine right now. Nothing here is guessed. */
export interface MachineNow {
  power: Power;
  /** Set while the machine is being started, in milliseconds since the first ask. */
  startingFor?: number;
  /** What has really happened so far on the way up. */
  steps: readonly { key: 'asked' | 'power' | 'program'; done: boolean }[];
  /** Milliseconds since the last message, when that is long enough to matter. */
  silentFor?: number;
  practice: boolean;
}

/** One copy of the shop's files, from a saved receipt. */
export type ShopCopy = Pick<ReceiptView, 'rev' | 'kind' | 'device' | 'file' | 'rowsBefore' | 'rowsAfter'>;

export type LineJob = JobInSnapshot & { mine: boolean; name?: string };

export type FileBytes = Pick<EventOf<'bytes'>, 'file' | 'at' | 'hex'>;
