import type { JobInSnapshot, JobState, Mode, ReceiptView } from '@1994/contract';
import { newRows, proofOf, type Reading } from './proof';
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
  | 'old_app' | 'saved_in_browser' | 'refreshing' | 'read_back' | 'idle';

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
export type Result = JobState | 'refreshing' | 'practice' | 'saved_in_browser' | 'read_back';
/** The one word for a job, from what was said about it and its proof. Nothing about the connection is in it. */
export function resultOf(job: JobInSnapshot, page: Page, phone: Phone): Result {
  const { id, kind, state } = job;
  const { mode = 'cloud', behind, stored } = phone;
  const sent = behind?.(id);
  // The contract: this is the word of the database and it needs no receipt. But something else went out under this number, so it is no word about that.
  if (state === 'undone') return !sent || sent.kind === kind ? 'undone' : 'unsure';
  // A copy that goes back runs in the same line, but there the driver types nothing.
  if (state !== 'saved') return state === 'typing' && kind === 'restore' ? 'checking' : state;
  const proof = proofOf(job, { ...phone, page, mode });
  if (!proof) return 'refreshing';
  // It was proven before, and only the receipt went away with the right to see it.
  if (proof === 'unsure') return sent?.proven === undefined || kind === 'undo' ? 'unsure' : 'saved';
  if (mode === 'practice') return stored?.has(id) ? 'saved_in_browser' : 'practice';
  return mode === 'old_pc' ? 'read_back' : kind === 'undo' ? 'undone' : 'saved';
}

/** These are over. The connection, the door and the power change nothing about them. */
export const OVER: ReadonlySet<StatusKey> = new Set<StatusKey>(['saved', 'undone', 'refused', 'conflict', 'unsure', 'set_aside', 'dropped', 'saved_in_browser', 'read_back']);

export function says(page: Page, id: string, phone: Phone = {}): Status {
  const { mode = 'cloud', offline = false, waiting = 0 } = phone;
  const status = (key: StatusKey): Status => ({ key, offline, waiting });
  const job = page.jobs.get(id);
  const result = job && resultOf(job, page, { ...phone, mode });
  if (result && OVER.has(result)) {
    const proof = job.state === 'saved' && proofOf(job, { ...phone, page, mode });
    return { ...status(result), ...(proof && proof !== 'unsure' && { line: receiptLine(proof) }) };
  }
  if (mode === 'cloud') {
    if (phone.machine === 'old_app') return status('old_app');
    if (!job && waiting) return status('waiting_on_phone');
    if (offline && job?.state !== 'typing' && job?.state !== 'checking') return status('offline');
    if (phone.databaseAsleep) return status('database_asleep');
    const own = machineSays(page, phone);
    if (own && !(own === 'refreshing' && offline && job?.state === 'typing')) return status(own);
    if (!job || job.state === 'waiting') {
      if (page.paused) return status('line_paused');
      if (page.keyboard?.holder === 'person') return status('keyboard_taken');
    }
  }
  // The copy in the browser has a plug too. What it kept stays kept.
  if (mode === 'practice' && (job?.state === 'waiting' || job?.state === 'typing' || job?.state === 'checking') && page.power && page.power !== 'on') return status(page.power === 'starting' ? 'machine_starting' : 'power_cut');
  if (!result) return status(mode === 'practice' ? 'practice' : 'idle');
  return job?.state === 'waiting' ? { ...status('waiting'), position: job.queuePosition! + 1 } : status(result);
}
