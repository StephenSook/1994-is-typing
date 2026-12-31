import type { JobState, Mode, ReceiptView } from '@1994/contract';
import type { Page } from './store';

export interface Phone {
  mode?: Mode;
  storedJobId?: string;
  waiting?: number;
  offline?: boolean;
  databaseAsleep?: boolean;
  machine?: 'starting' | 'wait' | 'aws';
}

type StatusKey = JobState | 'waiting_on_phone' | 'offline' | 'machine_starting' | 'machine_wait'
  | 'database_asleep' | 'power_cut' | 'line_paused' | 'keyboard_taken' | 'practice'
  | 'saved_in_browser' | 'refreshing' | 'read_back' | 'idle';

export interface Status {
  key: StatusKey;
  offline: boolean;
  waiting: number;
  position?: number;
  line?: { key: ReceiptView['kind']; added?: number; unchanged?: number };
}

function receiptLine({ kind, rowsBefore, rowsAfter }: ReceiptView) {
  if (kind === 'add' && rowsBefore !== undefined && rowsAfter === rowsBefore + 1) {
    return { key: kind, added: rowsAfter - rowsBefore, unchanged: rowsBefore };
  }
  return { key: kind };
}

export function says(page: Page, id: string, phone: Phone = {}): Status {
  const { mode = 'cloud', offline = false, waiting = 0 } = phone;
  const status = (key: StatusKey): Status => ({ key, offline, waiting });
  const job = page.jobs.get(id);
  if (mode === 'cloud') {
    if (!job && waiting) return status('waiting_on_phone');
    if (offline && job?.state !== 'typing' && job?.state !== 'checking') return status('offline');
    if (phone.databaseAsleep) return status('database_asleep');
    if (page.power === 'stopped' || page.power === 'stop_asked') return status('power_cut');
    if (phone.machine === 'starting' || page.power === 'starting') return status('machine_starting');
    if (phone.machine === 'wait') return status('machine_wait');
    if (page.needSnapshot && !(offline && job?.state === 'typing')) return status('refreshing');
    if (!job || job.state === 'waiting') {
      if (page.paused) return status('line_paused');
      if (page.keyboard?.holder === 'person') return status('keyboard_taken');
    }
  }
  if (!job) return status(mode === 'practice' ? 'practice' : 'idle');
  if (job.state === 'waiting') return { ...status('waiting'), position: job.queuePosition! + 1 };
  if (job.state !== 'saved') return status(job.state);
  const { receipt } = job;
  if (page.needSnapshot || receipt?.jobId !== id || receipt.kind !== job.kind || receipt.rev > page.headRev) {
    return status('refreshing');
  }
  if (mode === 'practice') return status(phone.storedJobId === id ? 'saved_in_browser' : 'practice');
  if (mode === 'old_pc') return status('read_back');
  return { ...status('saved'), line: receiptLine(receipt) };
}
