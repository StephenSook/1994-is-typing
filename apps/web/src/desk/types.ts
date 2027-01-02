import type { BoxRule, Form, Key, LiveEvent, UndoPreview } from '@1994/contract';
import type { Now } from '../app/now';
import type { ProgramNamed } from '../app/programs';
import type { ScreenState } from '../look/crt/state';
import type { Question } from './history/asked';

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
/** checking = it was there, and a new picture of it is on its way. */
export type MachineState = 'on' | 'off' | 'starting' | 'checking' | 'none';

/** Why the shop shows nothing that an undo would take. The words have the same names. */
export type NoPreview = 'undoSlow' | 'undoCannot';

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
  /** Which entries a place draws. With none it draws nothing any more. */
  see?: (place: string, ids?: readonly string[]) => void;
  cut?: (q: Question) => void;
  /** The old computer stands still, or goes on. Only the one in this browser can do that. */
  hold?: (on: boolean) => void;
  take?: () => void;
  give?: () => void;
  press?: (key: Key) => void;
  restore?: (q: Question) => void;
  /** What would go with this entry. It can take minutes. Undefined: no answer came, and the phone says so. */
  previewUndo?: (jobId: string, signal?: AbortSignal, shopId?: string) => Promise<UndoPreview | NoPreview | undefined>;
  undo?: (preview: UndoPreview, q?: Question) => Promise<boolean | undefined>;
  /** Asks once more what became of something that this tab asked. */
  lookAgain?: (id: string) => void;
  /** Starts the copy of the program in this browser. */
  practise?: (newBook?: boolean) => void;
  /** Takes away all that this page keeps in this browser. `unsent` says which entries have no good end yet. */
  forget?: { run: () => void; unsent: string };
  /** Hands out one of the shop's files as it is now. */
  download?: (file: string) => void;
}
