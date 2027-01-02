// What the readers in crates/watch answer, compiled from Rust. Nothing here decides anything.

export type Files = [name: string, bytes: Uint8Array][];
/** One screen as the readers take it: the old letters as hex. */
export interface Frame { rows: number; cells: string }

/** Each question of crates/watch/src/ask.rs, with the shape of its answer. */
export interface Questions {
  look: [{ frame: Frame; table: string }, { lines: string[]; keys: { at: [row: number, col: number]; word: string; key: string }[] }];
  columns: [{ folder: string; file: string }, { columns: { name: string }[] }];
  encode: [{ table: string; text: string }, number[] | null];
}

export interface Rules {
  ask<K extends keyof Questions>(op: K, question: Questions[K][0]): Questions[K][1];
  /** Keeps the files of one copy under a name, so that a question can point at them. */
  keep(folder: string, letters: string, files: Files): void;
  forget(folder: string): void;
}
