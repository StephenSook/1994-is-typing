// Is this the receipt of this entry? Letters and signs count. Only what the form declares for a box may differ, and the same rules stand in
// docs/plan/CONTRACT.md, under "The key of a record in a receipt" and "One rule for the fill and one for the pattern".
import type { ReceiptView, Role, UndoPreview } from '@1994/contract';
import { customer } from '../app/programs/sccv';
import { judge, newRows, type Sent, type Told } from './proof';

export { newRows, proofOf, type Reading, type Sent, type Told } from './proof';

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
/** All three values are there and agree. Nothing is excused. */
const allThree = (f: Box, form: Told) => foundRight(f, form) && shownRight(f, form);
/** The whole evidence for one box. Where the screen cannot show it, `shown` is missing. A box with both contradicts itself. */
const proves = (f: Box, form: Told) => (f.notSeenOnScreen ? foundRight(f, form) && f.shown === undefined : allThree(f, form));

/** The box with the key names the record that changed, in the file and on the screen. Nothing may be hidden here. */
function namesItsRecord(f: Box, { kind, changedRowKey }: ReceiptView, form: Told): boolean {
  if (f.notSeenOnScreen || f.found === undefined || f.found !== changedRowKey) return false;
  if (!form.rowKey.picked) return proves({ ...f, asked: f.asked ?? f.found }, form);
  return f.shown === f.found && (f.asked === undefined ? isNumberOf(f.found, f.key, form) : kind === 'edit' && f.asked === f.found);
}

/** Nobody signs in on this page yet: everybody has the credential of a guest. Whoever brings a sign-in brings the role with the form. */
const ROLE: Role = 'guest';
/** The form keeps this box from this very role. Then it is hidden and never shown. The one that names the record never is. */
const isHidden = (key: string, { fields, rowKey }: Told) => key !== rowKey.box && !!fields.find((f) => f.key === key)?.hiddenFor.includes(ROLE);

/** Does the receipt agree with itself and with the form, whoever sent the entry: its file, one record, each box once and with its evidence? */
export function agrees(receipt: ReceiptView, form: Told = customer): boolean {
  const { kind, fields, hidden, file, restricted } = receipt;
  if (kind !== 'add' && kind !== 'edit' && kind !== 'undo') return true;
  if (file !== form.file) return false;
  const rows = newRows(receipt);
  if (kind === 'undo') return rows === -1 && !fields.length && !hidden.length;
  const right = (f: Box) => {
    const box = form.fields.find((b) => b.key === f.key);
    if (!box) return false;
    if (f.key === form.rowKey.box) return namesItsRecord(f, receipt, form);
    if (isHidden(f.key, form)) return false;
    return kind === 'add' && box.fixed !== undefined ? f.asked === box.fixed && allThree(f, form) : proves(f, form);
  };
  const there = new Set([...fields.map((f) => f.key), ...hidden]);
  // A new record tells of every box. A change tells of one at least, or says that it is about a part that this person cannot see. It says that
  // also when it names a hidden box.
  const whole = kind === 'add' ? form.fields.every((f) => there.has(f.key)) : restricted || (!hidden.length && fields.some((f) => f.key !== form.rowKey.box));
  return whole === true && there.size === fields.length + hidden.length && rows === (kind === 'add' ? 1 : 0)
    && fields.every(right) && hidden.every((key) => isHidden(key, form));
}

/** Is this the receipt of this entry? The number alone does not say so. What this phone sent needs its whole evidence, unless the box is hidden from this person now. */
export function isFor(receipt: ReceiptView, sent: Sent, form: Told = customer): boolean {
  const { kind, place, fields, hidden, restricted, changedRowKey } = receipt;
  if (kind !== sent.kind) return false;
  if (kind === 'undo') return receipt.targetJobId === sent.of && receipt.goneRowKey === sent.goneRow;
  if (kind === 'restore') return String(receipt.sameAsRev) === sent.of;
  if (kind !== 'add' && kind !== 'edit') return true;
  const own = Object.entries(sent.send);
  if (!own.length || (kind === 'edit' && changedRowKey !== sent.row?.key)) return false;
  // A part that this person cannot see is one of the boxes that were sent. Else the receipt is about another change.
  const gone = (key: string) => !form.fields.some((f) => f.key === key);
  if (restricted && !own.some(([key]) => hidden.includes(key) || gone(key))) return false;
  const same = ([key, value]: [string, string]) => {
    // `agrees` has looked if this box may be hidden. A box that left the form is not in the receipt of a new record, and nothing names it. In a
    // change it is a part that this person cannot see.
    if (hidden.includes(key) || ((kind === 'add' || restricted) && gone(key))) return true;
    const said = fields.find((f) => f.key === key);
    // The practice copy writes the marks of a pattern into the request. The cloud keeps it letter by letter.
    return said?.asked !== undefined && (said.asked === value || (place === 'practice' && bare(key, said.asked, form) === bare(key, value, form)));
  };
  // An edit shows the change that was asked for and no other one. In a new record the key and a box with a fixed value come from the program and
  // the database, and so does an empty text, because the box was hidden from this person when the entry was taken. What the form hides today says
  // nothing about that time.
  const known = (f: Box) => Object.hasOwn(sent.send, f.key) || f.key === form.rowKey.box
    || (kind === 'add' && (form.fields.some((b) => b.key === f.key && b.fixed !== undefined) || (f.asked === '' && allThree(f, form))));
  return own.every(same) && fields.every(known);
}

/** The preview of an undo names the record that the add made: its file and its key, and the box with the key says the same. A form without such a box has only the values: each one is there, and it is the one in the file. */
export const previewFits = ({ gone }: UndoPreview, { file, changedRowKey, fields }: Pick<ReceiptView, 'file' | 'changedRowKey' | 'fields'>, { rowKey }: Told = customer) =>
  gone.every((g) => g.file === file && g.key === changedRowKey && (rowKey.box !== undefined ? g.before[rowKey.box] === g.key
    : Object.keys(g.before).length === fields.length && fields.every((f) => f.found !== undefined && g.before[f.key] === f.found)));

judge.fits = (receipt, sent, form) => agrees(receipt, form) && (!sent || isFor(receipt, sent, form));
