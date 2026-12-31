// Short ways to say what a shop did. Every receipt goes through the contract, so none of them can have a shape that no server sends.
import { ReceiptView, type JobInSnapshot, type JobKind, type Vals } from '@1994/contract';
import jobSaved from '@1994/contract/recorded/events/job-saved.json';
import { customer } from '../../src/app/programs/sccv';
import { atRest, type Now } from '../../src/app/now';
import { initial, type Page } from '../../src/phone/store';
import type { Mine } from '../../src/session';

export const form = customer;
export const SHOP = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

interface Event { kind?: JobKind; found?: Vals; device?: string; state?: 'saved' | 'undone'; rows?: [number, number]; hidden?: boolean }
export const receipt = (rev: number, { kind = 'add', found = kind === 'add' || kind === 'edit' ? { name: 'SAMPLE' } : {}, device = 'Phone', rows = kind === 'add' ? [22, 23] : [23, 23], hidden = false }: Event = {}): ReceiptView => ReceiptView.parse({
  ...jobSaved.value.receipt, jobId: id(rev), rev, kind, device, hidden, rowsBefore: rows[0], rowsAfter: rows[1],
  fields: Object.entries(found).map(([key, value]) => ({ key, asked: value, shown: value, found: value })),
});
export const done = (rev: number, event: Event = {}): JobInSnapshot => ({ id: id(rev), kind: event.kind ?? 'add', state: event.state ?? 'saved', stateVersion: 4, receipt: receipt(rev, event) }) as JobInSnapshot;
export const sent = (rev: number, more: Partial<Mine> = {}): Mine => ({ id: id(rev), shopId: SHOP, kind: 'add', formId: 'customer', formVersion: 1, values: {}, send: {}, taken: true, tried: true, ...more });

export const page = (jobs: JobInSnapshot[], more: Partial<Page> = {}): Page => ({
  ...initial(SHOP), needSnapshot: false, power: 'on', fence: 1, seq: 1, headRev: Math.max(1, ...jobs.map((j) => ('receipt' in j && j.receipt ? j.receipt.rev : 1))), jobs: new Map(jobs.map((j) => [j.id, j])), ...more,
});
export const now = (jobs: JobInSnapshot[], mine: Mine[] = [], more: Partial<Now> = {}): Now => ({ ...atRest(true, mine, 0), shop: true, shopId: SHOP, link: 'open', page: page(jobs), ...more });
