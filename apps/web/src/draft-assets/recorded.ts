// Recorded messages of the old program, for the workshop page and the tests. The product never imports this file.
import { LiveEvent, ReceiptView, type Form, type JobInSnapshot } from '@1994/contract';
import jobSaved from '@1994/contract/recorded/events/job-saved.json';
import { withPage } from '../app/withPage';
import { told, type NowStore } from '../app/now';
import { customer } from '../app/programs/sccv';
import { typedSoFar } from '../desk/oldText';
import { fits } from '../phone/match';
import { initial, receive, type Page } from '../phone/store';
import run from './sample-run.json';

const SHOP = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
type Bare = LiveEvent extends infer E ? (E extends unknown ? Omit<E, 'shopId' | 'fence' | 'seq'> : never) : never;

const frames = new Map(run.frames.map(({ name, event }) => [name, event as unknown as Bare]));
export const screenNames = [...frames.keys()];

/** Speaks to a page as the machine does: each message gets the next number and goes through the contract and the store. */
export function machine(store: NowStore) {
  let seq = 0;
  // Nobody can be asked here, so what was recorded proves, as in the practice copy.
  let page: Page = { ...initial(SHOP), local: (job: JobInSnapshot) => fits(job, told(store.get())) };
  return (...events: Bare[]) => {
    for (const event of events) {
      page = receive(page, LiveEvent.parse({ ...event, shopId: SHOP, fence: 2, seq: ++seq }), Date.now());
      store.set({ ...withPage(store.get(), page, customer), valuesShown: true });
    }
  };
}

/** The whole picture of a recorded step. The recording keeps only what changed, so the steps before it are put together first. */
export function screen(name: string): Bare {
  const rows = { cells: new Uint8Array(2000).fill(32), colours: new Uint8Array(2000) };
  const bytes = (data: string) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const data = (all: Uint8Array) => btoa(String.fromCharCode(...all));
  for (const [step, event] of frames) {
    if (event.t !== 'screen') continue;
    if (event.full) { rows.cells = bytes(event.cells); rows.colours = bytes(event.colours); }
    else for (const part of event.changed) { rows.cells.set(bytes(part.cells), part.row * 80); rows.colours.set(bytes(part.colours), part.row * 80); }
    if (step === name) return { t: 'screen', full: true, frame: screenNames.indexOf(name) + 1, rows: 25, cols: 80, cells: data(rows.cells), colours: data(rows.colours), cursor: event.cursor, table: 'cp860' };
  }
  throw Error(`No recorded screen is called ${name}`);
}

type Job = Extract<LiveEvent, { t: 'job' }>;
let version = 0;
export const snapshot = (jobs: Extract<LiveEvent, { t: 'snapshot' }>['jobs'] = []): Bare => ({ t: 'snapshot', headRev: 1, eventNo: 1, rightsVersion: 1, power: 'on', paused: false, jobs });
export const job = (id: string, state: Job['state'], more: Partial<Job> = {}): Bare => ({ t: 'job', headRev: state === 'saved' ? 2 : 1, id, kind: 'add', state, stateVersion: ++version, ...(state === 'waiting' && { queuePosition: 0 }), ...more } as Bare);
export const box = (jobId: string, key: string, phase: 'started' | 'matched' | 'changed' | 'failed'): Bare => ({ t: 'box', jobId, key, phase });

/** The recorded receipt for this entry. "shown" comes from the recorded screen, letter by letter. */
export function receiptFor(jobId: string, sent: Record<string, string>): ReceiptView {
  const last = [snapshot(), screen('question-correct')].reduce((page, event, i) => receive(page, LiveEvent.parse({ ...event, shopId: SHOP, fence: 2, seq: i + 1 }), 0), initial(SHOP)).screen!;
  const on = (f: Form['fields'][number]) => typedSoFar(last, f.box.at);
  const { rowKey, fields } = customer;
  // The program picked this number, so it stands there without being asked for.
  const key = fields.find((f) => f.key === rowKey.box)!;
  const number = on(key).trim();
  const boxes = fields.flatMap((f) => { const word = sent[f.key] ?? f.fixed ?? ''; return f === key ? [] : [{ key: f.key, asked: word, shown: word && on(f), found: word }]; });
  return ReceiptView.parse({ ...jobSaved.value.receipt, jobId, rev: 2, changedRowKey: number, fields: [{ key: key.key, shown: number, found: number }, ...boxes] });
}

/** One whole recorded entry with the pauses of the real run. [wait in ms, message] */
export function recordedEntry(id: string, sent: Record<string, string>): (readonly [number, Bare])[] {
  const typed = (key: string, step: string) => [[220, box(id, key, 'started')], [420, screen(step)], [240, box(id, key, 'matched')]] as const;
  const letters = screenNames.filter((n) => n.startsWith('name-key-'));
  const name = Uint8Array.from(sent.name ?? ' ', (c) => c.charCodeAt(0));
  return [
    [300, job(id, 'typing')], [200, screen('form-open')], [400, box(id, 'name', 'started')], ...letters.map((step) => [125, screen(step)] as const), [260, box(id, 'name', 'matched')],
    ...typed('address', 'box-address'), ...typed('city', 'box-city'), ...typed('postcode', 'box-postcode'), ...typed('state', 'box-state'), ...typed('phone', 'box-phone'),
    ...typed('rg', 'box-rg'), ...typed('cic', 'box-cic'), ...typed('birthday', 'box-birthday'), [240, screen('question-correct')], [700, job(id, 'checking')],
    [900, { t: 'bytes', file: 'CVBCLIEN.DBF', at: 5754, hex: [...name].map((b) => b.toString(16).padStart(2, '0')).join('') }],
    [900, job(id, 'saved', { receipt: receiptFor(id, sent) })], [300, screen('main-menu')],
  ];
}
