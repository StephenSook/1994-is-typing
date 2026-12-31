// What counts as a fault in what was spoken. Nothing here knows where the words come from, so each rule can be shown to fail.

/** Words that were spoken, and when. */
export interface Heard { at: number; words: string }
/** Words that the page put into a place that a screen reader watches. */
export interface Given { at: number; words: string }

/** Shorter than this, a state may go by unspoken: the next one is already there before the voice gets to it. */
export const STANDS = 1500;

/** Without the marks that keep two directions of writing apart. */
export const plain = (words: string) => words.replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const escaped = (words: string) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The words as whole words, so that "Name" is not found in "Surname". */
export const holds = (spoken: string, words: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escaped(plain(words))}(?![\\p{L}\\p{N}])`, 'iu').test(plain(spoken));

/** What VoiceOver says about the kind and the state of a box. Without these and the letters in it, only its name is left. */
const KINDS = /\b(secure |search )?(edit text|text field|insertion point.*|pop ?up button|radio button|radio group|combo box|required|invalid data|invalid entry|has focus|has keyboard focus|selected|unselected|blank|empty|\d+ of \d+|group|web content)\b/gi;
const IS_BOX = /\b(edit text|text field|pop ?up button|radio button|combo box)\b/i;

/** A box that a person stands in must say what it is for, and that it is a box. */
export function nameless(label: string, spoken: readonly string[]): string[] {
  const all = spoken.map(plain).filter(Boolean);
  if (!all.length) return [`${label}: nothing was spoken`];
  const boxes = all.filter((words) => IS_BOX.test(words));
  if (!boxes.length) return [`${label}: not spoken as a box, but as "${all.join(' / ')}"`];
  if (boxes.some((words) => holds(words, label))) return [];
  const rest = boxes.map((words) => words.replace(KINDS, '').replace(/[\s,.]+/g, ' ').trim()).filter(Boolean);
  return [rest.length ? `${label}: spoken as "${rest.join(' / ')}"` : `${label}: a box without a name`];
}

/** Each state that stood long enough is spoken once, in the order of the page, and never before the page had it. */
export function states(given: readonly Given[], heard: readonly Heard[], end: number): string[] {
  const faults: string[] = [];
  const stood = given.filter((state, i) => state.words && (given[i + 1]?.at ?? end) - state.at >= STANDS);
  if (!stood.length) return ['the page gave no state that stood long enough to be spoken'];
  let last = { at: 0, words: '' };
  for (const state of stood) {
    const all = heard.filter(({ words }) => holds(words, state.words));
    const first = all[0];
    if (!first) { faults.push(`"${state.words}" was never spoken`); continue; }
    if (all.length > 1) faults.push(`"${state.words}" was spoken ${all.length} times`);
    if (first.at < state.at) faults.push(`"${state.words}" was spoken before the page had it`);
    if (first.at < last.at) faults.push(`"${state.words}" was spoken before "${last.words}"`);
    last = { at: first.at, words: state.words };
  }
  return faults;
}

/** "Saved" is spoken after the receipt was let go, and not before. */
export function savedAfter(receipt: number, heard: readonly Heard[]): string[] {
  const saved = heard.filter(({ words }) => holds(words, 'Saved'));
  if (!saved.length) return ['"Saved" was never spoken'];
  return saved.filter(({ at }) => at < receipt).map(({ words }) => `spoken before the receipt: "${words}"`);
}

/** All these words were spoken. */
export const missing = (wanted: readonly string[], heard: readonly Heard[]) => wanted.filter((words) => !heard.some((one) => holds(one.words, words))).map((words) => `"${words}" was never spoken`);

/** The headings in their order, each with its level. */
export function headings(wanted: readonly { level: number; words: string }[], heard: readonly Heard[]): string[] {
  const faults: string[] = [];
  let from = 0;
  for (const { level, words } of wanted) {
    const at = heard.findIndex((one, i) => i >= from && holds(one.words, words) && holds(one.words, `heading level ${level}`));
    if (at < 0) faults.push(`heading level ${level} "${words}" was not spoken in its place`);
    else from = at + 1;
  }
  return faults;
}
