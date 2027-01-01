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
const whole = (words: string) => `(?<![\\p{L}\\p{N}])${escaped(plain(words))}(?![\\p{L}\\p{N}])`;
/** Without words there is nothing to find, or an empty name would be in everything. */
export const holds = (spoken: string, words: string) => plain(words) !== '' && new RegExp(whole(words), 'iu').test(plain(spoken));

interface Said { at: number; turn: number; place: number; all: string; sure: boolean }
/** Every place where the words are spoken, also twice in one breath. Sure: they open a sentence, or they follow themselves. In "Not saved" they do not, and that is no "Saved". */
const places = (words: string, heard: readonly Heard[]): Said[] => heard.flatMap(({ at, words: spoken }, turn) => {
  const all = plain(spoken);
  const opens = new RegExp(`(^|[.!?]|${whole(words)}[,;:]?)$`, 'iu');
  return [...all.matchAll(new RegExp(whole(words), 'giu'))].map(({ index }) => ({ at, turn, place: index, all, sure: opens.test(all.slice(0, index).trimEnd()) }));
});
const earlier = (a: Said, b: Said) => (a.at - b.at || a.turn - b.turn || a.place - b.place) < 0;

/** What VoiceOver says about the kind and the state of a box. Without these and the letters in it, only its name is left. */
const KINDS = /\b(secure |search )?(edit text|text field|insertion point.*|pop ?up button|radio button|radio group|combo box|required|invalid data|invalid entry|has focus|has keyboard focus|selected|unselected|blank|empty|\d+ of \d+|group|web content)\b/gi;
const IS_BOX = /\b(edit text|text field|pop ?up button|radio button|combo box)\b/i;
/** Words of the voice about its own way, before the name. */
const WAY = /^(first|last) form element /i;

/**
 * A box that a person stands in must say what it is for, and that it is a box. The name comes first, then the letters in the box, its state and its kind.
 * What follows the kind is help or an error, such as "Fill in Name", and that is no name.
 */
export function nameless(label: string, spoken: readonly string[]): string[] {
  const name = plain(label);
  if (!name) return ['the page has a box without a label'];
  const all = spoken.map(plain).filter(Boolean);
  if (!all.length) return [`${name}: nothing was spoken`];
  const boxes = all.filter((words) => IS_BOX.test(words));
  if (!boxes.length) return [`${name}: not spoken as a box, but as "${all.join(' / ')}"`];
  const called = boxes.map((words) => words.slice(0, words.search(IS_BOX)).replace(WAY, '').replace(KINDS, '').replace(/[\s,.]+/g, ' ').trim());
  if (called.some((words) => new RegExp(`^${whole(name.replace(/[\s,.]+/g, ' ').trim())}`, 'iu').test(words))) return [];
  const rest = called.filter(Boolean);
  return [rest.length ? `${name}: spoken as "${rest.join(' / ')}"` : `${name}: a box without a name`];
}

/** What the page may show on the way to the first state that the test waits for: the entry is written down and waits for its turn. Nothing else may come, however short. */
const PASSING = /^(\d+ waiting on this phone|Sent, no answer yet|Waiting)$/;

/** What the page has to show between the press and the end. The states come from here and not from the page, or a wrong one would only have to be spoken well. */
export function went(wanted: readonly string[], given: readonly Given[]): string[] {
  const all = given.map(({ words }) => words).filter(Boolean);
  const begun = all.findIndex((words) => !PASSING.test(words));
  return wanted.length && JSON.stringify(begun < 0 ? [] : all.slice(begun)) === JSON.stringify(wanted) ? [] : [`the page went "${all.join(' / ')}", and not "${wanted.join(' / ')}"`];
}

/** Each state that stood long enough is spoken once, in the order of the page, and never before the page had it. */
export function states(given: readonly Given[], heard: readonly Heard[], end: number): string[] {
  const faults: string[] = [];
  const stood = given.filter((state, i) => state.words && (given[i + 1]?.at ?? end) - state.at >= STANDS);
  if (!stood.length) return ['the page gave no state that stood long enough to be spoken'];
  let last: { said: Said; words: string } | undefined;
  for (const state of stood) {
    const found = places(state.words, heard);
    const all = found.filter(({ sure }) => sure);
    // "Waiting" is also in "1 waiting on this phone", which is another state. Anything else that holds the words says something that the page did not.
    const longer = given.filter(({ words }) => words !== state.words && holds(words, state.words)).flatMap(({ words }) => places(words, heard).map(({ turn, place }) => ({ turn, place, end: place + plain(words).length })));
    for (const one of found) if (!one.sure && !longer.some(({ turn, place, end }) => turn === one.turn && place <= one.place && one.place < end)) faults.push(`"${state.words}" was spoken as something else: "${one.all}"`);
    const first = all[0];
    if (!first) { faults.push(`"${state.words}" was never spoken`); continue; }
    if (all.length > 1) faults.push(`"${state.words}" was spoken ${all.length} times`);
    if (first.at < state.at) faults.push(`"${state.words}" was spoken before the page had it`);
    if (last && earlier(first, last.said)) faults.push(`"${state.words}" was spoken before "${last.words}"`);
    last = { said: first, words: state.words };
  }
  return faults;
}

/** What the page says under "Saved" when the checker found the one new record in the file of a shop. No other save ends like this. */
export const SHOP_LINE = /^Found in the shop's file\. 1 new row\. \d+ old rows? the same\.$/;
const SHOP_SAVE = new RegExp(`^Saved\\.? ${SHOP_LINE.source.slice(1)}`);

/** The same on the page, where the two lines can also be two pieces. */
export const SHOP_PAGE = new RegExp(`^Saved(\\. )?${SHOP_LINE.source.slice(1)}`);

/** The save in a shop is spoken once, in exactly its own words, and after the receipt was let go. "Saved in this browser" is another one. */
export function savedAfter(receipt: number, heard: readonly Heard[]): string[] {
  const all = heard.filter(({ words }) => holds(words, 'Saved')).map(({ at, words }) => ({ at, words: plain(words) }));
  const saved = all.filter(({ words }) => SHOP_SAVE.test(words));
  const faults = all.filter((one) => !saved.includes(one)).map(({ words }) => `not the words of a save in a shop: "${words}"`);
  if (!saved.length) faults.push('the save in the shop was never spoken');
  if (saved.length > 1) faults.push(`the save in the shop was spoken ${saved.length} times`);
  return [...faults, ...all.filter(({ at }) => at < receipt).map(({ words }) => `spoken before the receipt: "${words}"`)];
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
