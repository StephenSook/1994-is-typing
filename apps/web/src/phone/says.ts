import type { DoorAnswer, JobState, Mode, ReceiptView, Vals } from '@1994/contract';
import type { Page } from './store';

export interface Phone {
  mode?: Mode;
  storedJobId?: string;
  waiting?: number;
  offline?: boolean;
  databaseAsleep?: boolean;
  machine?: 'starting' | 'wait' | 'aws' | 'old_app';
}

/** What the door's answer means for the words on the page. */
export function fromDoor(answer: DoorAnswer): Phone {
  switch (answer.source) {
    case 'practice': return { mode: 'practice' };
    case 'old_pc': return { mode: 'old_pc' };
    case 'starting': return { mode: 'cloud', machine: 'starting', databaseAsleep: answer.waitingFor === 'database' };
    default: return { mode: 'cloud', machine: answer.source };
  }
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

export const onlyLetters = (text = '') => text.replace(/[^\p{L}\p{N}]/gu, '');

/** Is this the receipt of these words? The number alone does not say so. A program may add its own marks, and a practice copy takes zeros off a number. */
export function isFor({ place, fields, hidden }: ReceiptView, send: Vals): boolean {
  const words = (text?: string) => (place === 'practice' ? onlyLetters(text).replace(/^0+/, '') : onlyLetters(text));
  return Object.entries(send).every(([key, value]) => {
    const asked = fields.find((f) => f.key === key)?.asked;
    return (hidden && asked === undefined) || words(asked) === words(value);
  });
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
    if (phone.machine === 'old_app') return status('old_app');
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
  if (page.needSnapshot || receipt?.jobId !== id || receipt.place !== mode || receipt.kind !== job.kind || receipt.rev > page.headRev) {
    return status('refreshing');
  }
  if (mode === 'practice') return status(phone.storedJobId === id ? 'saved_in_browser' : 'practice');
  if (mode === 'old_pc') return status('read_back');
  return { ...status('saved'), line: receiptLine(receipt) };
}
