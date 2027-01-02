// One kind of question for put back, undo and cut, and one record for each yes. What became of it is read from the one store.
import type { CutRequest, Form, JobInSnapshot, JobKind, Role } from '@1994/contract';
import { jobOf, provenBy, savedBy, type Now, type NowStore } from '../../app/now';
import { seenNow, stands as stood, type Seen } from '../../app/seen';
import { sure } from '../../phone/page';
import { may, namesFor, ROLE } from './rights';

/** What the person saw when the question opened. The yes is about this and nothing else. For a cut `jobId` is what `nextEntry` says. */
export interface Question extends Seen {
  kind: 'restore' | 'undo' | 'cut';
  shopId: string;
  device?: string;
  /** The number of the copy, the record that goes, or the moment of the cut. */
  target: string;
  /** The file of the record that goes. */
  file?: string;
  /** The entries that are newer than the copy. All of them are undone when it is back. */
  newer?: string;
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

export const typed = (kind: JobKind) => kind === 'add' || kind === 'edit';
const OPEN: ReadonlySet<string> = new Set(['waiting', 'typing', 'checking']);
/** What a cut is about: the entry in the computer, or the next one in the line. When there is none, the undo or the copy that is there. */
export function nextEntry({ page }: Pick<Now, 'page'>): JobInSnapshot | undefined {
  const place = (j: JobInSnapshot) => (typed(j.kind) ? 0 : 1e6) + (j.state === 'waiting' ? 1 + (j.queuePosition ?? 0) : 0);
  return [...(page?.jobs.values() ?? [])].filter((j) => OPEN.has(j.state) && (typed(j.kind) || j.kind === 'undo' || j.kind === 'restore')).sort((a, b) => place(a) - place(b))[0];
}

const deviceOf = (now: Now, jobId: string | undefined) => (jobId === undefined ? undefined : jobOf(now, jobId)?.receipt?.device);
/** A question about the shop as it is now. None while the page waits for a new picture of it. */
export function open(now: Now, kind: Question['kind'], target: string, about?: string): Question | undefined {
  const jobId = kind === 'cut' ? nextEntry(now)?.id : about;
  const { page } = now;
  if (!page || page.needSnapshot || (kind !== 'cut' && (!jobId || !jobOf(now, jobId)))) return undefined;
  const newer = kind === 'restore' && [...page.jobs.values()].filter((j) => (provenBy(now, j)?.rev ?? 0) > Number(target)).map((j) => j.id).join();
  return { ...seenNow(now, jobId), kind, shopId: now.shopId ?? page.shopId, target, ...(newer && { newer }), ...(jobId !== undefined && { device: deviceOf(now, jobId) }) };
}
/** "waits" = nothing is known to be different, and the next picture of the shop has to say so first. Until then no yes goes out. */
export function stands(q: Question, now: Now): 'yes' | 'waits' | 'no' {
  // The name of the shop can come after its first picture.
  const is = stood({ ...q, shopId: now.shopId && q.shopId }, now);
  if (!now.page || is === 'no') return is;
  const [job, device] = [q.jobId === undefined ? undefined : jobOf(now, q.jobId), deviceOf(now, q.jobId)];
  if (now.page.fence !== q.fence || job?.stateVersion !== q.stateVersion || (q.kind === 'cut' && nextEntry(now)?.id !== q.jobId)) return 'no';
  // A new picture takes the receipt away until the shop was asked about the entry again.
  return device === q.device ? is : device === undefined ? 'waits' : 'no';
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

const NO: ReadonlySet<string> = new Set(['refused', 'conflict', 'dropped']);

/**
 * How far it is. Proven only over the receipt of an answer: app/now.ts, provenBy. An undo is done when that one names the entry, the file and the record of the
 * yes. A copy is back when it names the copy, and every newer entry is undone.
 */
export function stateOf(ask: Ask, now: Now): State {
  const { id, q, said } = ask;
  const { page } = now;
  const job = q.kind === 'cut' ? undefined : jobOf(now, id);
  const waits = !page || !sure(page);
  // The shop said that it has it, and then that it does not.
  if (!job) return said === 'accepted' && !waits && q.kind !== 'cut' ? 'unknown' : said;
  if (NO.has(job.state)) return 'refused';
  const receipt = savedBy(now, job);
  // The shop is asked about it, and has not answered yet.
  if (!receipt && (OPEN.has(job.state) || job.state === 'saved') && page?.proofs.get(id) !== 'unfit' && !now.silent.has(id)) return 'accepted';
  if (!receipt || receipt.rev <= q.head) return 'unknown';
  if (q.kind === 'undo') return receipt.targetJobId === q.jobId && receipt.file === q.file && receipt.goneRowKey === q.target ? 'proven' : 'unknown';
  if (String(receipt.sameAsRev) !== q.target) return 'unknown';
  if (waits) return 'accepted';
  // The shop was not asked yet what became of this one.
  const asks = (one: JobInSnapshot) => one.state === 'saved' && typeof page.proofs.get(one.id) !== 'object' && page.proofs.get(one.id) !== 'unfit' && !now.silent.has(one.id);
  const newer = (q.newer?.split(',') ?? []).map((one) => jobOf(now, one));
  const stays = [...page.jobs.values()].some((one) => { const rev = savedBy(now, one)?.rev ?? 0; return rev > Number(q.target) && rev < receipt.rev; });
  if (stays || newer.some((one) => one?.state !== 'undone' && !(one && asks(one)))) return 'unknown';
  return newer.some((one) => one!.state !== 'undone') ? 'accepted' : 'proven';
}

/** Only an entry that was added can be taken back. Whether this one can, the shop says. */
export function canUndo(now: Now, jobId: string, role: Role = ROLE): boolean {
  const job = jobOf(now, jobId);
  return job?.kind === 'add' && job.state === 'saved' && may(role, 'undo', now.mine.some((m) => m.id === jobId));
}

/** The record of this entry stands in the shop's file now, known by its own key and not changed since. */
export function inFile(now: Now, form: Pick<Form, 'id'>, jobId: string, row?: Ask['row']): boolean {
  const receipt = savedBy(now, jobOf(now, jobId));
  const key = receipt?.changedRowKey;
  if (!receipt || !key || !now.page) return false;
  return receipt.rev === now.page.headRev || now.page.records?.get(`${form.id} ${key}`) === receipt.rev || (row?.key === key && row.rev === receipt.rev && row.head === now.page.headRev);
}

/** What an entry is called, from its receipt or from what this person wrote. */
export function nameOf(now: Now, form: Parameters<typeof namesFor>[0], jobId: string | undefined): string | undefined {
  const receipt = jobId === undefined ? undefined : jobOf(now, jobId)?.receipt;
  const own = now.mine.find((m) => m.id === jobId)?.send;
  return namesFor(form).map((key) => receipt?.fields.find((b) => b.key === key)?.found ?? own?.[key]).find(Boolean);
}
