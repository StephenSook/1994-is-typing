// Short ways to say what a shop did. Every receipt goes through the contract, so none of them can have a shape that no server sends.
import { ReceiptView, type JobInSnapshot, type JobKind, type Vals } from '@1994/contract';
import { customer } from '../../src/app/programs/sccv';
import { atRest, type Now } from '../../src/app/now';
import type { Ask, Question } from '../../src/desk/history/asked';
import { initial, type Page } from '../../src/phone/store';
import type { Mine } from '../../src/session';

export const form = customer;
export const SHOP = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
/** The whole evidence of a new record: each box of the form, and the number that the program picked. */
export const boxesOf = (key: string, sent: Vals) => form.fields.map((f) => {
  if (f.key === form.rowKey.box) return { key: f.key, shown: key, found: key };
  const word = sent[f.key] ?? f.fixed ?? '';
  return { key: f.key, asked: word, shown: word, found: word };
});
export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

interface Event { kind?: JobKind; found?: Vals; device?: string; state?: JobInSnapshot['state']; /** The names of the boxes that are kept from this person. */ hidden?: string[]; /** The record. An add has one of its own. */ key?: string; target?: string; /** The copy that was put back. */ of?: number }
const typed = (kind: JobKind) => kind === 'add' || kind === 'edit';
export const receipt = (rev: number, { kind = 'add', found = typed(kind) ? { name: 'SAMPLE' } : {}, device = 'Phone', hidden = [], key = `k${rev}`, target = id(2), of = 1 }: Event = {}) => ReceiptView.parse({
  jobId: id(rev), place: 'cloud', rev, kind, device, hidden, ms: 5, rowsBefore: 23, rowsAfter: kind === 'add' ? 24 : kind === 'undo' ? 22 : 23,
  fields: Object.entries(found).map(([k, value]) => ({ key: k, asked: value, shown: value, found: value })),
  ...((typed(kind) || kind === 'undo') && { file: form.file }), ...(typed(kind) && { changedRowKey: key }), ...(kind === 'edit' && hidden.length && { restricted: true }),
  ...(kind === 'undo' && { goneRowKey: key, targetJobId: target, laterJobsSame: true }), ...(kind === 'restore' && { sameAsRev: of }),
});
export const done = (rev: number, event: Event = {}): JobInSnapshot => ({ id: id(rev), kind: event.kind ?? 'add', state: event.state ?? 'saved', stateVersion: 4, receipt: receipt(rev, event) }) as JobInSnapshot;
export const sent = (rev: number, more: Partial<Mine> = {}): Mine => ({ id: id(rev), shopId: SHOP, kind: 'add', formId: 'customer', formVersion: 1, values: {}, send: {}, taken: true, tried: true, ...more });

export const page = (jobs: JobInSnapshot[], more: Partial<Page> = {}): Page => ({
  ...initial(SHOP), live: true, needSnapshot: false, proofs: new Map(jobs.flatMap((j) => (j.receipt ? [[j.id, { at: 1, plain: true }] as const] : []))), power: 'on', fence: 1, seq: 1, headRev: Math.max(1, ...jobs.map((j) => ('receipt' in j && j.receipt ? j.receipt.rev : 1))), jobs: new Map(jobs.map((j) => [j.id, j])), ...more,
});
export const now = (jobs: JobInSnapshot[], mine: Mine[] = [], more: Partial<Now> = {}): Now => ({ ...atRest(true, mine, 0), shop: true, shopId: SHOP, link: 'open', page: page(jobs), ...more });
export const question = (q: Partial<Question> & Pick<Question, 'kind' | 'target'>): Question => ({ shopId: SHOP, mode: 'cloud', gone: 0, fence: 1, head: 3, ...q });
export const ask = (rev: number, q: Question, said: Ask['said'] = 'accepted', more: Partial<Ask> = {}): Ask => ({ id: id(rev), q, said, ...more });
