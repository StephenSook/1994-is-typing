// Short ways to say what a shop did. Every receipt goes through the contract, so none of them can have a shape that no server sends.
// The names of the records are the ones of the newer contract (docs/plan/CONTRACT.md), and come after that check.
import { ReceiptView, type JobInSnapshot, type JobKind, type Vals } from '@1994/contract';
import jobSaved from '@1994/contract/recorded/events/job-saved.json';
import { customer } from '../../src/app/programs/sccv';
import { atRest, type Now } from '../../src/app/now';
import type { Ask, Named, Question } from '../../src/desk/history/asked';
import { initial, type Page } from '../../src/phone/store';
import type { Mine } from '../../src/session';

export const form = customer;
export const SHOP = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

interface Event { kind?: JobKind; found?: Vals; device?: string; state?: JobInSnapshot['state']; rows?: [number, number]; hidden?: boolean; /** The record. An add has one of its own. */ key?: string | null; target?: string }
const typed = (kind: JobKind) => kind === 'add' || kind === 'edit';
export const receipt = (rev: number, { kind = 'add', found = typed(kind) ? { name: 'SAMPLE' } : {}, device = 'Phone', rows = kind === 'add' ? [22, 23] : kind === 'undo' ? [23, 22] : [23, 23], hidden = false, key = `k${rev}`, target }: Event = {}): Named => ({
  ...ReceiptView.parse({
    ...jobSaved.value.receipt, jobId: id(rev), rev, kind, device, hidden, rowsBefore: rows[0], rowsAfter: rows[1],
    fields: Object.entries(found).map(([k, value]) => ({ key: k, asked: value, shown: value, found: value })),
  }),
  ...(key !== null && typed(kind) && { changedRowKey: key }), ...(key !== null && kind === 'undo' && { goneRowKey: key, file: 'CVBCLIEN.DBF' }), ...(target && { targetJobId: target }),
});
export const done = (rev: number, event: Event = {}): JobInSnapshot => ({ id: id(rev), kind: event.kind ?? 'add', state: event.state ?? 'saved', stateVersion: 4, receipt: receipt(rev, event) }) as JobInSnapshot;
export const sent = (rev: number, more: Partial<Mine> = {}): Mine => ({ id: id(rev), shopId: SHOP, kind: 'add', formId: 'customer', formVersion: 1, values: {}, send: {}, taken: true, tried: true, ...more });

export const page = (jobs: JobInSnapshot[], more: Partial<Page> = {}): Page => ({
  ...initial(SHOP), needSnapshot: false, power: 'on', fence: 1, seq: 1, headRev: Math.max(1, ...jobs.map((j) => ('receipt' in j && j.receipt ? j.receipt.rev : 1))), jobs: new Map(jobs.map((j) => [j.id, j])), ...more,
});
export const now = (jobs: JobInSnapshot[], mine: Mine[] = [], more: Partial<Now> = {}): Now => ({ ...atRest(true, mine, 0), shop: true, shopId: SHOP, link: 'open', page: page(jobs), ...more });
export const question = (q: Partial<Question> & Pick<Question, 'kind' | 'target'>): Question => ({ shopId: SHOP, mode: 'cloud', epoch: 0, fence: 1, head: 3, ...q });
export const ask = (rev: number, q: Question, said: Ask['said'] = 'accepted', more: Partial<Ask> = {}): Ask => ({ id: id(rev), q, said, ...more });
