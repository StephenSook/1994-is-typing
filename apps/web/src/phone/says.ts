import type { JobInSnapshot, JobState, Mode, ReceiptView } from '@1994/contract';
import { newRows, type Reading } from './proof';
import type { Page } from './store';

export interface Phone {
  mode?: Mode;
  /** Entries that this browser has written down together with their receipt. */
  stored?: ReadonlySet<string>;
  waiting?: number;
  offline?: boolean;
  databaseAsleep?: boolean;
  machine?: 'starting' | 'wait' | 'aws' | 'old_app';
  /** The entries that this phone sent, and the form they were written in. */
  behind?: Reading['behind'];
  form?: Reading['form'];
}

export type StatusKey = JobState | 'waiting_on_phone' | 'offline' | 'machine_starting' | 'machine_wait'
  | 'database_asleep' | 'power_cut' | 'line_paused' | 'keyboard_taken' | 'practice'
  | 'old_app' | 'saved_in_browser' | 'saved_at' | 'undone_at' | 'refreshing' | 'read_back' | 'idle';

export interface Status {
  key: StatusKey;
  offline: boolean;
  waiting: number;
  position?: number;
  line?: { key: ReceiptView['kind']; added?: number; unchanged?: number;
    /** It changed a box that this person may not see. */ restricted?: true;
    /** The old program finds another record by this name. */ byNumber?: true };
}

function receiptLine(receipt: ReceiptView) {
  const { kind, changedRowKey, notInIndex, restricted } = receipt;
  return {
    key: kind, ...(kind === 'add' && newRows(receipt) === 1 && { added: 1, unchanged: receipt.rowsBefore }),
    ...(restricted && { restricted }), ...(notInIndex?.some(({ key }) => key === changedRowKey) && { byNumber: true as const }),
  };
}

/** What the old computer itself does. The phone and the desk both ask here, so they say the same. Nothing = it is there and it works. */
export function machineSays(page: Pick<Page, 'power' | 'needSnapshot'>, { machine, mode }: Phone = {}): StatusKey | undefined {
  if (page.power === 'stopped' || page.power === 'stop_asked') return 'power_cut';
  if (machine === 'starting' || page.power === 'starting') return 'machine_starting';
  if (machine === 'wait') return 'machine_wait';
  return page.needSnapshot && mode !== 'practice' ? 'refreshing' : undefined;
}

/** A word that needs nothing beside it. */
export type Result = JobState | 'saved_at' | 'undone_at' | 'refreshing' | 'practice' | 'saved_in_browser' | 'read_back';
/** The one word for a job, from what was said about it and its proof. Nothing about the connection is in it. */
export function resultOf({ id, kind, state }: JobInSnapshot, { proofs }: Pick<Page, 'proofs'>, { mode = 'cloud', stored }: Phone): Result {
  // A copy that goes back runs in the same line, but there the driver types nothing.
  if (state === 'typing' && kind === 'restore') return 'checking';
  const on = proofs.get(id);
  // Somebody was told once that it is in the book. So whatever the line says now, it has to be looked up again.
  if (state !== 'saved' && state !== 'undone') return state === 'checking' && on === 'gone' ? 'refreshing' : state;
  // Only an answer of the database proves one of these two: docs/plan/CONTRACT.md, rules 1 and 8.
  if (!on) return 'checking';
  if (typeof on === 'string') return on === 'gone' ? 'refreshing' : 'unsure';
  const undone = state === 'undone' || kind === 'undo';
  if (mode === 'practice' && !undone) return stored?.has(id) ? 'saved_in_browser' : 'practice';
  if (mode === 'old_pc') return 'read_back';
  return undone ? (on.plain ? 'undone' : 'undone_at') : on.plain ? 'saved' : 'saved_at';
}

/** These are over. The connection, the door and the power change nothing about them. */
export const OVER: ReadonlySet<StatusKey> = new Set<StatusKey>(['saved', 'undone', 'saved_at', 'undone_at', 'refused', 'conflict', 'unsure', 'set_aside', 'dropped', 'saved_in_browser', 'read_back']);

export function says(page: Page, id: string, phone: Phone = {}): Status {
  const { mode = 'cloud', offline = false, waiting = 0 } = phone;
  const status = (key: StatusKey): Status => ({ key, offline, waiting });
  const job = page.jobs.get(id);
  const result = job && resultOf(job, page, { ...phone, mode });
  if (result && OVER.has(result)) return { ...status(result), ...(job.receipt && result !== 'unsure' && { line: receiptLine(job.receipt as ReceiptView) }) };
  if (mode === 'cloud') {
    if (phone.machine === 'old_app') return status('old_app');
    if (!job && waiting) return status('waiting_on_phone');
    if (offline && job?.state !== 'typing' && job?.state !== 'checking') return status('offline');
    if (phone.databaseAsleep) return status('database_asleep');
    const own = machineSays(page, phone);
    if (own && !(own === 'refreshing' && job)) return status(own);
    if (!job || job.state === 'waiting') {
      if (page.paused) return status('line_paused');
      if (page.keyboard?.holder === 'person') return status('keyboard_taken');
    }
  }
  // The copy in the browser has a plug too. What it kept stays kept.
  if (mode === 'practice' && (job?.state === 'waiting' || job?.state === 'typing' || job?.state === 'checking')) {
    if (page.power && page.power !== 'on') return status(page.power === 'starting' ? 'machine_starting' : 'power_cut');
    if (page.paused) return status('line_paused');
  }
  if (!result) return status(mode === 'practice' ? 'practice' : 'idle');
  return job?.state === 'waiting' ? { ...status('waiting'), ...(job.queuePosition !== undefined && { position: job.queuePosition + 1 }) } : status(result);
}
