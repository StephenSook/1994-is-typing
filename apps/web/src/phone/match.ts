// Is this the receipt of this entry? Letters and signs count. Only what the form declares for a box may differ, and the same rules stand in
// docs/plan/CONTRACT.md, under "The key of a record in a receipt" and "One rule for the fill and one for the pattern".
import type { Form, JobInSnapshot, Mode, ReceiptView } from '@1994/contract';
import type { Mine } from '../session';
import { customer } from '../app/programs/sccv';
import type { Page } from './store';

/** What the form says about a receipt: its boxes, the file that a save writes, and where the key of the record stands. */
export type Told = Pick<Form, 'fields' | 'file' | 'rowKey'>;
/** The whole entry that this phone sent. `of` and `goneRow` only for one that takes another back. */
export type Sent = Pick<Mine, 'kind' | 'send' | 'of' | 'goneRow'> & { row?: Pick<NonNullable<Mine['row']>, 'key'> };
type Box = ReceiptView['fields'][number];

const unfilled = (text: string) => text.replace(/ +$/, '');

/** The letters without the signs that the pattern prints between them. A sign at any other place is one of the letters. A number is read from the right. */
function unmasked(shown: string, mask: string, fromRight: boolean): string {
  const way = (letters: string[]) => (fromRight ? letters.reverse() : letters);
  const letters = way([...shown]);
  const out: string[] = [];
  let at = 0;
  for (const slot of way([...mask])) {
    if (at === letters.length) break;
    if ('9AX'.includes(slot)) out.push(letters[at++]!);
    else if (letters[at] === slot) at++;
  }
  return way([...out, ...letters.slice(at)]).join('');
}

/** A value without what the program itself adds to such a box: the spaces that fill it, the marks of its pattern, the zeros in front of a number. */
function bare(key: string, text: string, { fields }: Told): string {
  const field = fields.find((f) => f.key === key);
  if (!field) return text;
  const { mask, number, readBack } = field.box;
  const isNumber = field.kind === 'number';
  let value = readBack === 'same' ? text : unfilled(text);
  // An empty box shows its pattern with spaces in it, so the fill goes once more.
  if (readBack === 'masked' && mask) value = unfilled(unmasked(value, mask, isNumber));
  return isNumber && number ? value.replace(/^ +/, '').replace(/^(-?)0+(?=[0-9])/, '$1') : value;
}

const isPicked = (key: string, { rowKey }: Told) => rowKey.picked && rowKey.box === key;
/** A number as the program counts its records: digits, no zero in front, and it fits the column. */
const isNumberOf = (text: string, key: string, { fields }: Told) => /^[1-9][0-9]*$/.test(text) && text.length <= (fields.find((f) => f.key === key)?.box.maxBytes ?? 0);

/** What has to stand in a box. Nobody asks for the number that the program picks, so there the file says which one it is. */
const wanted = ({ key, asked, found }: Box, form: Told) => asked ?? (found !== undefined && isPicked(key, form) && isNumberOf(found, key, form) ? found : undefined);
export const shownRight = (f: Box, form: Told = customer) => {
  const word = wanted(f, form);
  return word !== undefined && f.shown !== undefined && (isPicked(f.key, form) ? f.shown === word : bare(f.key, f.shown, form) === bare(f.key, word, form));
};
export const foundRight = (f: Box, form: Told = customer) => f.found !== undefined && f.found === wanted(f, form);
/** The whole evidence for one box: the file, and the screen where the program shows it. */
const proves = (f: Box, form: Told) => foundRight(f, form) && (f.notSeenOnScreen || shownRight(f, form));
/** Undefined when nobody counted. */
export const newRows = ({ rowsBefore, rowsAfter }: ReceiptView) => (rowsBefore === undefined || rowsAfter === undefined ? undefined : rowsAfter - rowsBefore);

/** The box with the key names the record that changed, in the file and on the screen. Nothing may be hidden here. */
function namesItsRecord(f: Box, { kind, changedRowKey }: ReceiptView, form: Told): boolean {
  if (f.notSeenOnScreen || f.found === undefined || f.found !== changedRowKey) return false;
  if (!form.rowKey.picked) return proves({ ...f, asked: f.asked ?? f.found }, form);
  return f.shown === f.found && (f.asked === undefined ? isNumberOf(f.found, f.key, form) : kind === 'edit' && f.asked === f.found);
}

/** Does the receipt agree with itself: the same words in the file and on the screen, each box once, one record, and no row too many or too few? */
export function agrees(receipt: ReceiptView, form: Told = customer): boolean {
  const { kind, fields, hidden } = receipt;
  if (kind !== 'add' && kind !== 'edit') return true;
  const key = form.rowKey.box;
  const right = (f: Box) => {
    if (f.key === key) return namesItsRecord(f, receipt, form);
    // What a role may not see is left out, and says nothing against it. What stands there still has to agree.
    const asked = f.asked ?? (hidden ? f.found ?? f.shown : undefined);
    const told = { asked, found: f.found ?? (hidden ? asked : undefined), shown: f.shown ?? (hidden ? asked : undefined) };
    return (hidden && asked === undefined) || proves({ ...f, ...told }, form);
  };
  const rows = newRows(receipt);
  return new Set(fields.map((f) => f.key)).size === fields.length && (rows === undefined || rows === (kind === 'add' ? 1 : 0))
    && (kind !== 'add' || !form.rowKey.picked || !key || fields.some((f) => f.key === key)) && (hidden || fields.length > 0) && fields.every(right);
}

/** Is this the receipt of this entry? The number alone does not say so. What this phone sent needs its whole evidence, also when something is hidden. */
export function isFor(receipt: ReceiptView, sent: Sent, form: Told = customer): boolean {
  const { kind, place, fields, hidden, file, changedRowKey } = receipt;
  if (kind !== sent.kind) return false;
  if (kind !== 'add' && kind !== 'edit' && kind !== 'undo') return true;
  if (file !== form.file) return false;
  if (kind === 'undo') return receipt.targetJobId === sent.of && receipt.goneRowKey === sent.goneRow && newRows(receipt) === -1;
  const own = Object.entries(sent.send);
  const { box, picked } = form.rowKey;
  // In a new record the database fills the boxes with a fixed value, and the program can pick the key.
  const fixed = kind === 'add' ? form.fields.flatMap((f) => (f.fixed === undefined ? [] : [[f.key, f.fixed] as const])) : [];
  const record = kind === 'edit' ? sent.row?.key : picked || !box ? changedRowKey : own.find(([key]) => key === box)?.[1];
  if (!own.length || record === undefined || changedRowKey !== record) return false;
  const same = (key: string, value: string) => {
    const [said, twice] = fields.filter((f) => f.key === key);
    // The practice copy writes the marks of a pattern into the request. The cloud keeps it letter by letter.
    return said?.asked !== undefined && !twice && (said.asked === value || (place === 'practice' && bare(key, said.asked, form) === bare(key, value, form))) && proves(said, form);
  };
  const isHidden = (key: string) => hidden && fields.every((f) => f.key !== key || (f.asked ?? f.shown ?? f.found) === undefined);
  // Any other box of a new record was filled by nobody that we know of.
  const known = new Set([...own, ...fixed].map(([key]) => key));
  return own.every(([key, value]) => same(key, value)) && fixed.every(([key, value]) => same(key, value) || isHidden(key))
    && (kind === 'edit' || fields.every((f) => known.has(f.key) || isPicked(f.key, form) || isHidden(f.key)));
}

/** What this phone wrote down about the entry with this number. Nothing: it is not from this phone. */
export type Behind = (id: string) => (Sent & { /** The shop said later that it has no such number. */ gone?: boolean; /** It was proven before. */ proven?: number }) | undefined;
/** Where a receipt is read, and the entry it has to be about. */
export interface Reading { page: Page; mode?: Mode; behind?: Behind; form?: Told }

/**
 * What may be said of an entry that the machine calls saved. Everything on the page asks this one rule, so no part of it says more
 * than another: 'unsure' when the receipt speaks against it, and nothing while the receipt is not there, belongs to something else,
 * or what the page knows of the shop can be wrong. A connection that is gone makes nothing wrong.
 */
export function proofOf({ id, kind, receipt, stateVersion }: JobInSnapshot, { page, mode, behind, form }: Reading): ReceiptView | 'unsure' | undefined {
  // An older word about this entry proves nothing any more.
  if (Math.max(page.jobs.get(id)?.stateVersion ?? 0, page.omitted.get(id) ?? 0) > stateVersion) return undefined;
  if ((page.needSnapshot && !page.away) || receipt?.jobId !== id || receipt.kind !== kind || receipt.place !== mode || receipt.rev > page.headRev) return undefined;
  const sent = behind?.(id);
  return !sent?.gone && agrees(receipt, form) && (!sent || isFor(receipt, sent, form)) ? receipt : 'unsure';
}
