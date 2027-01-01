import type { JobState, Mode, ReceiptView } from '@1994/contract';
import { newRows, proofOf, type Reading } from './match';
import type { Page } from './store';

export interface Phone {
  mode?: Mode;
  storedJobId?: string;
  waiting?: number;
  offline?: boolean;
  databaseAsleep?: boolean;
  machine?: 'starting' | 'wait' | 'aws' | 'old_app';
  /** The entry that this phone sent under this number, and the form it was written in. */
  words?: Pick<Reading, 'sent' | 'form' | 'gone'>;
}

type StatusKey = JobState | 'waiting_on_phone' | 'offline' | 'machine_starting' | 'machine_wait'
  | 'database_asleep' | 'power_cut' | 'line_paused' | 'keyboard_taken' | 'practice'
  | 'old_app' | 'saved_in_browser' | 'refreshing' | 'read_back' | 'idle';

export interface Status {
  key: StatusKey;
  offline: boolean;
  waiting: number;
  position?: number;
  line?: { key: ReceiptView['kind']; added?: number; unchanged?: number };
}

function receiptLine(receipt: ReceiptView) {
  const { kind } = receipt;
  return kind === 'add' && newRows(receipt) === 1 ? { key: kind, added: 1, unchanged: receipt.rowsBefore } : { key: kind };
}

/** What the old computer itself does. The phone and the desk both ask here, so they say the same. Nothing = it is there and it works. */
export function machineSays(page: Pick<Page, 'power' | 'needSnapshot'>, { machine, mode }: Phone = {}): StatusKey | undefined {
  if (page.power === 'stopped' || page.power === 'stop_asked') return 'power_cut';
  if (machine === 'starting' || page.power === 'starting') return 'machine_starting';
  if (machine === 'wait') return 'machine_wait';
  return page.needSnapshot && mode !== 'practice' ? 'refreshing' : undefined;
}

export function says(page: Page, id: string, phone: Phone = {}): Status {
  const { mode = 'cloud', offline = false, waiting = 0 } = phone;
  const status = (key: StatusKey): Status => ({ key, offline, waiting });
  const job = page.jobs.get(id);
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
  if (!job) return status(mode === 'practice' ? 'practice' : 'idle');
  if (job.state === 'waiting') return { ...status('waiting'), position: job.queuePosition! + 1 };
  // Something else went out under this number, so this is no word about it.
  if (job.state === 'undone' && phone.words?.sent && phone.words.sent.kind !== job.kind) return status('unsure');
  if (job.state !== 'saved') return status(job.state);
  const receipt = proofOf(job, { page, mode, ...phone.words });
  if (!receipt) return status('refreshing');
  if (receipt === 'unsure') return status('unsure');
  if (mode === 'practice') return status(phone.storedJobId === id ? 'saved_in_browser' : 'practice');
  if (mode === 'old_pc') return status('read_back');
  return { ...status('saved'), line: receiptLine(receipt) };
}
