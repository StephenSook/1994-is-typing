import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Form, LiveEvent, CloudJob } from '@1994/contract';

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
