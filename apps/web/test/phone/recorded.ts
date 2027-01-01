import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Form, LiveEvent, CloudJob, type JobAnswer, type JobInSnapshot } from '@1994/contract';
import { fits } from '../../src/phone/match';
import type { Page } from '../../src/phone/page';
import type { Reading } from '../../src/phone/proof';
import { answer, type Came } from '../../src/phone/store';

export function recorded(path: string): unknown {
  const file = join(import.meta.dirname, '../../../../packages/contract/recorded', path + '.json');
  return JSON.parse(readFileSync(file, 'utf8')).value;
}

export function event<T extends LiveEvent['t']>(name: string, type: T) {
  const e = LiveEvent.parse(recorded('events/' + name));
  if (e.t !== type) throw Error(name);
  return e as Extract<LiveEvent, { t: T }>;
}

export const form = Form.parse(recorded('shapes/form'));
export const add = CloudJob.parse(recorded('requests/add'));
export const snapshot = event('snapshot', 'snapshot');

/** The shop answers a question about this entry, in time. The line looks at the receipt first: this does too. */
export const answered = (page: Page, { id, kind, state, stateVersion, reason, receipt, receiptTooLarge, targetJobId, queuePosition }: JobInSnapshot, { rightsVersion, reading = {}, ...came }: Partial<Came & { rightsVersion: number; reading: Reading }> = {}): Page => {
  const job = { id, kind, state, stateVersion, ...(reason && { reason }), ...(receipt && { receipt }), ...(receiptTooLarge && { receiptTooLarge }), ...(targetJobId && { targetJobId }), ...(queuePosition !== undefined && { queuePosition }) };
  return answer(page, { ...job, shopId: page.shopId, rightsVersion: rightsVersion ?? (page.rights || 1) } as JobAnswer, { at: 1, fits: fits(job, reading), ...came });
};
