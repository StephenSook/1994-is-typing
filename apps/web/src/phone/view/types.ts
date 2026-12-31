import type { JobState, ReceiptView } from '@1994/contract';

/** The one thing the phone says. The same keys and numbers as the phone logic gives. */
export type StatusKey = JobState | 'waiting_on_phone' | 'offline' | 'machine_starting' | 'machine_wait' | 'database_asleep' | 'power_cut'
  | 'line_paused' | 'keyboard_taken' | 'practice' | 'saved_in_browser' | 'refreshing' | 'read_back' | 'idle';

export interface Status {
  key: StatusKey;
  offline: boolean;
  /** Entries that are only on this phone. */
  waiting: number;
  /** Place in the line. 1 = next. */
  position?: number;
  line?: { key: ReceiptView['kind']; added?: number; unchanged?: number };
}

export type Problem =
  | { code: 'required' | 'mask' | 'choice' | 'date' | 'century' | 'number' | 'minus' | 'places' | 'unsupported' }
  | { code: 'letter'; at: number; letter: string }
  | { code: 'length'; bytes: number; limit: number };

/** One field after the rules looked at it. "shown" is how the old program will write it. */
export interface Checked { send: string | null; shown: string; problems: readonly Problem[] }

/** The old program, named by its own year when that year is proven. */
export interface OldProgram { name: string; year: number | null }
export const nameOf = (program: OldProgram) => (program.year === null ? program.name : String(program.year));

/** What the old program said when it refused, word for word, and a short line in the reader's language. */
export interface OldAnswer { words: string; meaning?: string }
