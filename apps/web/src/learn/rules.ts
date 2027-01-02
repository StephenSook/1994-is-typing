// The learner's own rules, compiled from Rust (crates/finder, through the door crates/watch). This file only carries the questions.
// Nothing here decides anything.
import type { BoxRule, Form, FormMap, KeyStep, Vals } from '@1994/contract';
import init, { ask, forget, keep } from './rules/watch.js';

export type Files = [name: string, bytes: Uint8Array][];
/** Each file with the hash of its bytes. */
export type Hashes = Record<string, string>;
/** Row, column, length in cells. Counts from 0. */
export type At = [row: number, col: number, length: number];
/** One screen as the rules read it. Letters and colours as hex. */
export interface Frame { rows: number; cursor: [number, number]; cells: string; colours: string }
export interface Around { before?: Frame; ours: At[]; moving: number[]; since: Frame[]; yes: Yes[]; step: string; boxes?: Filled[] }
/** One key that was allowed on one screen. A screen has the name of all its cells, but for what we typed into proven boxes. */
export interface Yes { screen: string; key: string }
/** A box with our text, and the screens before and after the text went in. */
export interface Filled { at: At; start: Frame; done: Frame; typed: string }
/** One text that wants to go in. `typed`: the screen before its first letter, and all letters since then. */
export interface Text { at: At; typed?: [Frame, string]; walked?: [Frame, Frame, Frame] }
/** What was seen on the way to the form, and since it opened. */
export interface Opened { way: Frame[]; opened: Frame[]; had: At[]; wrote: boolean }
/** One key that the program took, and the screen that it went in on. `from`: the box of the record whose value this letter belongs to. */
export interface Pressed { on: Frame; press: Press; from?: string }
/** One run of the old program, from its start to its last screen. */
export interface Run { steps: Pressed[]; last: Frame | null }
/** Why a key stays out. `allow`: nobody allowed this key on exactly this screen. `walk`: only the cursor can tell. The names of `No` in
 * crates/finder/src/learn/place.rs. */
export type No = { kind: 'allow'; why: { screen: string } } | { kind: 'ended' | 'unknown' | 'walk' | 'nothing' | 'differs'; why: string };
/** The keys that a map can hold. */
export type KeyName = Extract<KeyStep['press'], { key: string }>['key'];
export type Press = { key: string } | { command: string } | { typed: string };
export type Kind = 'text' | 'digits' | 'number' | 'date' | 'time';
export interface Guess { label: string; kind: Kind; slots: number; places: number; order: string; yearDigits: number; mark: string; choices: string[]; mask?: string }
export interface Asks { row: number; words: string; text: string; yes: string | null; no: string | null; judged: 'unknown' | 'harmless'; active: boolean }
export type What = 'question' | 'answers' | 'window' | 'box' | 'other';
export interface Look {
  lines: string[]; here: At | null; label: string | null; content: string | null; asks: Asks | null; letter: string | null; what: What | null;
  keys: { at: [number, number]; word: string; key: KeyName; role: 'danger' | 'save' | 'add' | 'list' | 'leave' | 'other' }[];
  /** Every key that takes something away, by a much wider reading. */
  danger: { word: string; key: KeyName }[];
}
export type Whose = 'ours' | 'letter' | 'borrowed' | 'kept' | 'empty';
export interface Idea { value: string; whose: Whose; how: string }
export interface Landed { file: string; row: number; alive: number; dead: number; oldRowsSame: boolean; found: Record<string, string[]> }
export interface Column { name: string; type: string; len: number; places: number }
export interface Place { at: number; len: number }
export interface Bytes { record: Place; columns: Record<string, Place>; bytes: number[]; differ: Place[] | null }
export interface Named { key: string; oldLabel: string; label: string; at: At }
/** What the checker says about a record. Nobody else says that one is saved.
 * `savedDateNotProven`: the record is in the file, and the program wrote a date by itself. We do not see its clock, so nobody can prove the date. */
export type State = 'saved' | 'savedDateNotProven' | 'notSaved';
/** `notRead`: files that the save changed and that nobody has read as a whole. */
export interface Proof { state: State; undated?: string[]; notRead?: string[]; why: string | null; openedAgain: boolean; /** a value that names it went in first */ lookedUp: boolean; /** another record was saved after it */ older: boolean; /** the values that the new start showed by itself */ readBack: Vals }
export interface Try { part: 'test' | 'unseen'; values: Vals; map: string; state: State; openedAgain: boolean; lookedUp: boolean; older: boolean; readBack: Vals }
export interface Verdict { published: boolean; why: string[]; test: [number, number]; unseen: [number, number] }
export interface Understood { bytes: number; of: number; unknown: Place[] }
export interface Seen {
  formId: string; formName: string; programId: string; language: string; table: string; tableProof: 'words' | 'person'; keyboard: string; evidenceId: string; provenLetters: string;
  startKeys: KeyStep[]; pathKeys: KeyStep[]; names: Named[]; endKeys: KeyStep[]; leaveKeys: KeyStep[]; afterSaveAnswers: FormMap['afterSaveAnswers'];
  boxes: { at: At; column: string; required: boolean; capitals: boolean; mask: string | null; choices: string[] | null; date: ['dmy' | 'mdy', number] | null; places: null; hint: string | null }[];
  title: { row: number; col: number; text: string }; screenPrint: string; maskedCells: At[]; file: string; keyColumn: string; openRow: FormMap['openRow']; dangerKeys: FormMap['dangerKeys'];
}

/** Each question of crates/watch/src/ask.rs, with the shape of its answer. */
export interface Questions {
  look: [{ frame: Frame; table: string; around?: Around; last?: Frame }, Look];
  may: [{ frame: Frame; table: string; press: Press; around?: Around; form?: Opened; text?: Text; given?: boolean }, No | null];
  shows: [{ before: Frame; frame: Frame; table: string; at: At; typed: string }, boolean];
  content: [{ frame: Frame; table: string; at: At }, string];
  guess: [{ content: string; label: string }, Guess];
  ideas: [{ folder: string; guess: Guess; held: string; seed: number }, Idea[]];
  same: [{ kind: Kind; typed: string; shown: string }, boolean];
  gone: [{ form: Frame; frame: Frame; idle: number[]; seen: At[] }, boolean];
  ends: [{ seen: At[]; at: At }, string | null];
  new_words: [{ folder: string; table: string; frame: Frame; before?: Frame; typed: string[] }, string | null];
  asked_words: [{ table: string; frame: Frame; row: number; typed: string[] }, string | null];
  value: [{ want: Omit<Guess, 'mask'>; seed: number; way: number }, string | null];
  letter_table: [{ folder: string; screens: string[] }, { proven?: string; ask?: string[]; unknown?: true }];
  record: [{ before: string; after: string; file?: string; typed: Vals }, Landed | null];
  held: [{ before: string; after: string; file: string; typed: Vals }, Record<string, string[]>];
  causes: [{ file: string; row: number; one: string; two: string; changed: [box: string, folder: string, row: number][] }, { noise: string[]; byBox: Record<string, string[]> }];
  prove: [{ boxes: { key: string; alone: string[] | null; held: string[] }[] }, [column: string | null, proof: 'changed' | 'holds' | 'none'][]];
  columns: [{ folder: string; file: string; row: number; typed: string[] }, { columns: Column[]; key: string | null }];
  old: [{ folder: string; texts: string[] }, boolean[]];
  mine: [{ before: string; after: string; file: string; row: number }, Vals];
  taken: [{ folder: string; value: string }, boolean];
  proven: [{ typed: string; stored: string; shown: string }, string];
  required: [{ empty: boolean; stopped: boolean; kind: string }, boolean];
  bytes: [{ folder: string; file: string; row: number; other?: string }, Bytes];
  names: [{ boxes: [label: string | null, at: At][] }, Named[]];
  print: [{ frame: Frame; table: string; holes: At[] }, string];
  title: [{ frame: Frame; table: string; first: At; covered: At[] }, Seen['title'] | null];
  build: [{ seen: Seen; before: string; afters: string[] }, { map: FormMap; form: Form; problems: string[] }];
  read_box: [{ frame: Frame; table: string; rule: BoxRule }, string | null];
  proof: [{ map: FormMap; before: string; after: string; asked: Vals; run: Run; again: [run: Run, empty: Frame, folder: string] | null; /** the folder after one more record and what was typed for it, when the new start began on it */ later?: [folder: string, values: Vals] }, Proof];
  strayed: [{ first: Hashes; now: Hashes; visits: Hashes[] }, string[]];
  understood: [{ folder: string; file: string; known: string[] }, Understood];
  publish: [{ tries: Try[]; earlier: Vals[] }, Verdict];
  encode: [{ table: string; text: string }, number[] | null];
  letters: [{ table: string }, string[]];
  digest: [{ of: unknown }, string];
}

export interface Rules {
  ask<K extends keyof Questions>(op: K, question: Questions[K][0]): Questions[K][1];
  /** Keeps the files of one copy under a name, so that a question can point at them. */
  keep(folder: string, letters: string, files: Files): void;
  forget(folder: string): void;
}

export async function loadRules(wasm: Uint8Array<ArrayBuffer> | WebAssembly.Module): Promise<Rules> {
  await init({ module_or_path: wasm });
  return {
    ask: (op, question) => JSON.parse(ask(JSON.stringify({ op, ...question }))) as never,
    keep(folder, letters, files) {
      const all = new Uint8Array(files.reduce((n, [, b]) => n + b.length, 0));
      files.reduce((at, [, b]) => { all.set(b, at); return at + b.length; }, 0);
      keep(folder, JSON.stringify([letters, files.map(([name, b]) => [name, b.length])]), all);
    },
    forget,
  };
}
