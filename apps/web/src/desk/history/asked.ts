// One kind of question for put back, undo and cut, and one record for each yes. What became of it is read from the one store.
import type { CutRequest, Form, JobInSnapshot, JobKind, Mode, ReceiptView, Role } from '@1994/contract';
import { jobOf, savedBy, type Now, type NowStore } from '../../app/now';
import { boxesFor, may, ROLE } from './rights';

/** What the person saw when the question opened. The yes is about this and nothing else. */
export interface Question {
  kind: 'restore' | 'undo' | 'cut';
  shopId: string;
  mode?: Mode;
  /** How often the page let go of a shop before. */
  epoch: number;
  fence: number;
  head: number;
  /** The entry it is about. For a cut: the one in the computer, or the next in the line. */
  jobId?: string;
  stateVersion?: number;
  device?: string;
  /** The number of the copy, the record that goes, or the moment of the cut. */
  target: string;
  /** The file of the record that goes. */
  file?: string;
}
/** One thing that this tab asked, under its own number. `said` = the answer to the request itself. */
export interface Ask {
  id: string;
  q: Question;
  said: 'asked' | 'accepted' | 'proven' | 'refused' | 'unknown';
  cutId?: string;
  /** The record of the entry, as the database had it at that head. */
  row?: { key: string; rev: number; head: number };
}
export type State = Ask['said'];
export type When = CutRequest['when'];
/** What the contract calls the proof of an undo, and the record of an entry. */
export type Named = ReceiptView & { file?: string; changedRowKey?: string; targetJobId?: string; goneRowKey?: string };

const typed = (kind: JobKind) => kind === 'add' || kind === 'edit';
/** The entry in the computer, or the next one in the line. */
export function nextEntry({ page }: Pick<Now, 'page'>): JobInSnapshot | undefined {
  const all = [...(page?.jobs.values() ?? [])].filter((j) => typed(j.kind));
  return all.find((j) => j.state === 'typing' || j.state === 'checking')
    ?? all.filter((j) => j.state === 'waiting').sort((a, b) => (a.queuePosition ?? 0) - (b.queuePosition ?? 0))[0];
}

/** Everything that has to stay the same. */
function seen(now: Now, kind: Question['kind'], jobId?: string): Omit<Question, 'target'> | undefined {
  const { page, phone: { mode }, epoch = 0 } = now;
  const job = kind === 'cut' ? nextEntry(now) : jobId === undefined ? undefined : jobOf(now, jobId);
  return page ? { kind, shopId: now.shopId ?? page.shopId, mode, epoch, fence: page.fence, head: page.headRev, jobId: job?.id, stateVersion: job?.stateVersion, device: job?.receipt?.device } : undefined;
}
/** A question about the shop as it is now. None while the page waits for a new picture of it. */
export function open(now: Now, kind: Question['kind'], target: string, jobId?: string): Question | undefined {
  const is = seen(now, kind, jobId);
  return is && !now.page!.needSnapshot && (kind === 'cut' || is.jobId) ? { ...is, target } : undefined;
}
/** "waits" = nothing is known to be different, and the next picture of the shop has to say so first. Until then no yes goes out. */
export function stands(q: Question, now: Now): 'yes' | 'waits' | 'no' {
  const is = seen(now, q.kind, q.jobId) ?? { ...q, shopId: now.shopId, mode: now.phone.mode, epoch: now.epoch ?? 0 };
  if ((Object.keys(is) as (keyof typeof is)[]).some((key) => is[key] !== q[key])) return 'no';
  return !now.page || now.page.needSnapshot ? 'waits' : 'yes';
}
export const sameQuestion = (a: Question, b: Question) => (Object.keys({ ...a, ...b }) as (keyof Question)[]).every((key) => a[key] === b[key]);

/** Writes down a yes. The same question once more, after no answer came, is the same thing asked. */
export function yes(now: NowStore, q: Question): string {
  const { asks = [] } = now.get();
  const before = asks.find((a) => a.said === 'unknown' && !a.cutId && sameQuestion(a.q, q));
  const id = before?.id ?? crypto.randomUUID();
  now.set({ asks: [...asks.filter((a) => a !== before), { id, q, said: 'asked' }] });
  return id;
}
/** What the shop said to it. False: the page let go of that shop, so nobody here asked. */
export function told(now: NowStore, id: string, change: Partial<Pick<Ask, 'said' | 'cutId' | 'row'>>): boolean {
  const { asks = [] } = now.get();
  if (!asks.some((a) => a.id === id)) return false;
  now.set({ asks: asks.map((a) => (a.id === id ? { ...a, ...change } : a)) });
  return true;
}

/** An undo is done when the receipt names the entry, the file and the record of the yes, and one row is gone. A copy is back when every newer entry is undone. */
function proves({ q, id }: Ask, receipt: Named | undefined, { page, phone }: Now): boolean {
  if (!page || receipt?.jobId !== id || receipt.kind !== q.kind || receipt.place !== phone.mode || receipt.rev <= q.head || receipt.rev > page.headRev) return false;
  if (q.kind === 'undo') return receipt.targetJobId === q.jobId && q.file !== undefined && receipt.file === q.file && receipt.goneRowKey === q.target && receipt.rowsBefore !== undefined && receipt.rowsAfter === receipt.rowsBefore - 1;
  const undone = new Set([...page.jobs.values()].filter((j) => j.state === 'undone').map((j) => j.receipt?.rev));
  for (let rev = Number(q.target) + 1; rev <= q.head; rev++) if (!undone.has(rev)) return false;
  return true;
}
const NO: ReadonlySet<string> = new Set(['refused', 'conflict', 'dropped']);
const OPEN: ReadonlySet<string> = new Set(['waiting', 'typing', 'checking']);

/** How far it is. Proven only with the proof in the store. */
export function stateOf(ask: Ask, now: Now): State {
  const { q, said } = ask;
  const waits = !now.page || now.page.needSnapshot;
  const job = q.kind === 'cut' ? undefined : jobOf(now, ask.id);
  // The shop said that it has it, and the next picture of the shop does not.
  if (!job) return said === 'accepted' && !waits && q.kind !== 'cut' ? 'unknown' : said;
  if (NO.has(job.state)) return 'refused';
  if (OPEN.has(job.state) || (job.state === 'saved' && waits)) return 'accepted';
  return job.state === 'saved' && proves(ask, job.receipt, now) ? 'proven' : 'unknown';
}

/** Only an entry that was added can be taken back. Whether this one can, the shop says. */
export function canUndo(now: Now, jobId: string, role: Role = ROLE): boolean {
  const job = jobOf(now, jobId);
  return job?.kind === 'add' && job.state === 'saved' && may(role, 'undo', now.mine.some((m) => m.id === jobId));
}

/** The record of this entry stands in the shop's file now, known by its own key and not changed since. */
export function inFile(now: Now, form: Pick<Form, 'id'>, jobId: string, row?: Ask['row']): boolean {
  const receipt: Named | undefined = savedBy(now, jobOf(now, jobId));
  const key = receipt?.changedRowKey;
  if (!receipt || !key || !now.page) return false;
  return now.page.records?.get(`${form.id} ${key}`) === receipt.rev || (row?.key === key && row.rev === receipt.rev && row.head === now.page.headRev);
}

/** What an entry is called, from its receipt or from what this person wrote. */
export function nameOf(now: Now, form: Pick<Form, 'fields'>, jobId: string | undefined): string | undefined {
  const receipt = jobId === undefined ? undefined : jobOf(now, jobId)?.receipt;
  const own = now.mine.find((m) => m.id === jobId)?.send;
  return boxesFor(form).map((f) => receipt?.fields.find((b) => b.key === f.key)?.found ?? own?.[f.key]).find(Boolean);
}
