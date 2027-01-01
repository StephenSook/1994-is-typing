// Is this the receipt of these words? Letters and signs count. Only what the form declares for a box may differ.
import type { Field, JobInSnapshot, JobKind, Mode, ReceiptView, Vals } from '@1994/contract';
import { customer } from '../app/programs/sccv';
import type { Page } from './store';

type Boxes = readonly Field[];
type Box = ReceiptView['fields'][number];

/** A value without what the program itself adds to such a box: the marks of its pattern, the zeros in front of a number, the spaces that fill a column. */
function bare(key: string, text: string, boxes: Boxes): string {
  const box = boxes.find((f) => f.key === key)?.box;
  let value = box?.readBack === 'same' ? text : text.trim();
  // In a pattern with X any letter can be the person's own, and so can the point of a number with cents.
  if (box?.mask && !box.mask.includes('X') && !box.number?.places) value = [...value].filter((c) => c !== ' ' && ('9A'.includes(c) || !box.mask!.includes(c))).join('');
  return box?.number ? value.replace(/^(-?)0+(?=\d)/, '$1') : value;
}

export const shownRight = ({ key, asked, shown }: Box, boxes: Boxes = customer.fields) => asked !== undefined && shown !== undefined && bare(key, shown, boxes) === bare(key, asked, boxes);
export const foundRight = ({ asked, found }: Box) => asked !== undefined && found === asked;
/** The whole evidence for one box: the file, and the screen where the program shows it. */
const proves = (f: Box, boxes?: Boxes) => foundRight(f) && (f.notSeenOnScreen || shownRight(f, boxes));
/** Undefined when nobody counted. */
export const newRows = ({ rowsBefore, rowsAfter }: ReceiptView) => (rowsBefore === undefined || rowsAfter === undefined ? undefined : rowsAfter - rowsBefore);

/** Does the receipt agree with itself: the same words in the file and on the screen, each box once, and no row too many or too few? */
export function agrees(receipt: ReceiptView, boxes?: Boxes): boolean {
  const { kind, fields, hidden } = receipt;
  if (kind !== 'add' && kind !== 'edit') return true;
  const right = (f: Box) => {
    // What a role may not see is left out, and says nothing against it. What stands there still has to agree.
    const asked = f.asked ?? (hidden ? f.found ?? f.shown : undefined);
    const told = { asked, found: f.found ?? (hidden ? asked : undefined), shown: f.shown ?? (hidden ? asked : undefined) };
    return (hidden && asked === undefined) || proves({ ...f, ...told }, boxes);
  };
  const rows = newRows(receipt);
  return new Set(fields.map((f) => f.key)).size === fields.length && (rows === undefined || rows === (kind === 'add' ? 1 : 0)) && (hidden || fields.length > 0) && fields.every(right);
}

/** Is this the receipt of these words? The number alone does not say so. What this phone sent needs its whole evidence, also when something is hidden. */
export function isFor({ kind, place, fields }: ReceiptView, send: Vals, boxes: Boxes = customer.fields): boolean {
  const same = (key: string, value: string) => {
    const [said, twice] = fields.filter((f) => f.key === key);
    // The practice copy writes the marks of a pattern into the request. The cloud keeps it letter by letter.
    return said?.asked !== undefined && !twice && (said.asked === value || (place === 'practice' && bare(key, said.asked, boxes) === bare(key, value, boxes))) && proves(said, boxes);
  };
  // In a new record a box that the person saw and left empty stays empty, whoever says so.
  const extra = (f: Box) => kind === 'add' && !Object.hasOwn(send, f.key) && [f.asked, f.found, f.shown].some((text) => text && bare(f.key, text, boxes)) && !boxes.find((b) => b.key === f.key)?.hiddenFor.includes('guest');
  return Object.entries(send).every(([key, value]) => same(key, value)) && !fields.some(extra);
}

/** Where a receipt is read, and the words it has to be about. `sent` and `send` are only known for an entry of this phone. */
export interface Reading { page: Page; mode?: Mode; sent?: JobKind; send?: Vals; /** The entry that this undo takes out. */ of?: string; boxes?: Boxes; /** The shop said later that it has no such number. */ gone?: boolean }

/**
 * What may be said of an entry that the machine calls saved. Everything on the page asks this one rule, so no part of it says more
 * than another: 'unsure' when the receipt speaks against it, and nothing while the receipt is not there, belongs to something else,
 * or the page waits for a new picture of the shop.
 */
export function proofOf({ id, kind, receipt, stateVersion }: JobInSnapshot, { page, mode, sent = kind, send, of, boxes, gone }: Reading): ReceiptView | 'unsure' | undefined {
  // An older word about this entry proves nothing any more.
  if ((page.jobs.get(id)?.stateVersion ?? 0) > stateVersion) return undefined;
  if (page.needSnapshot || receipt?.jobId !== id || receipt.kind !== kind || receipt.place !== mode || receipt.rev > page.headRev) return undefined;
  // As long as the undo is the newest copy, what it took out cannot stand in the book.
  if (kind === 'undo' && of && receipt.rev === page.headRev && (page.jobs.get(of)?.state ?? 'undone') !== 'undone') return undefined;
  return !gone && sent === kind && agrees(receipt, boxes) && (!send || isFor(receipt, send, boxes)) ? receipt : 'unsure';
}
