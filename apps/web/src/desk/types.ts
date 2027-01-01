import type { BoxRule, CutRequest, Form, Key, LiveEvent, UndoPreview } from '@1994/contract';
import type { Now } from '../app/now';
import type { ProgramNamed } from '../app/programs';
import type { ScreenState } from '../look/crt/state';

type EventOf<T> = Extract<LiveEvent, { t: T }>;

/** One picture of the old program: a letter byte and a colour byte for each cell. */
export type OldPicture = ScreenState;

/** The part of the old screen that is shown. */
export interface Crop { row: number; col: number; rows: number; cols: number }

/** Where a box is on the old screen: row, column, length. Counted from 0. */
export type BoxAt = BoxRule['at'];

/** Phase of one box, as the machine reports it. */
export type BoxPhase = EventOf<'box'>['phase'];

export type FileBytes = Pick<EventOf<'bytes'>, 'file' | 'at' | 'hex'>;

/** What the old computer is doing, from what is known and nothing else. "none" = there is no computer to show. */
export type MachineState = 'on' | 'off' | 'starting' | 'none';

/** Everything the desk and its windows show. All of it comes from the one store. */
export interface DeskState {
  now: Now;
  form: Form;
  program: ProgramNamed;
  /** What the old program is called in a sentence. */
  old: string;
  machine: MachineState;
  box?: BoxAt;
  boxKey?: string;
  /** Milliseconds without a word, when that is long enough to matter. */
  silentFor?: number;
  act: DeskActs;
}

/** Things a person can ask of the old computer here. One that is missing cannot be done now. */
export interface DeskActs {
  cut?: (when?: CutRequest['when'], jobId?: string) => void;
  take?: () => void;
  give?: () => void;
  press?: (key: Key) => void;
  restore?: (rev: number, head: number, shopId: string) => void;
  /** What would go with this entry. It can take minutes. Undefined: no answer came, and the phone says so. */
  previewUndo?: (jobId: string, signal?: AbortSignal) => Promise<UndoPreview | undefined>;
  undo?: (preview: UndoPreview) => Promise<void>;
  /** Starts the copy of the program in this browser. */
  practise?: (newBook?: boolean) => void;
  /** Takes away all that this page keeps in this browser. `unsent` says which entries no shop said yes to. */
  forget?: { run: () => void; unsent: string };
  /** Hands out one of the shop's files as it is now. */
  download?: (file: string) => void;
}
