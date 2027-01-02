import { expect, it } from 'vitest';
import { DoorAnswer, JobState, JobKind, type ReceiptView } from '@1994/contract';
import { customer } from '../../src/app/programs/sccv';
import { initial, receive, reconnect } from '../../src/phone/store';
import { fromDoor } from '../../src/phone/door';
import { says } from '../../src/phone/says';
import type { Reading } from '../../src/phone/proof';
import { answered, event, recorded, snapshot, add } from './recorded';

const base = receive(initial(add.shopId), snapshot, 0);
const job = (state: JobState) => event('job-' + state.replace('_', '-'), 'job');
const heard = (state: JobState) => receive(base, { ...job(state), seq: 2 }, 1);
/** The line says it, and then the shop answers a question about it. */
const stateFor = (state: JobState) => answered(heard(state), job(state));
const saved = stateFor('saved');

it.each(JobState.options)('recorded %s', state => {
  const page = stateFor(state);
  const status = says(page, add.id);
  expect(status.key).toBe(state);
  // Out of a message alone everything is believed but that it is saved or taken back.
  expect(says(heard(state), add.id).key).toBe(state === 'saved' || state === 'undone' ? 'checking' : state);
  if (state === 'waiting') expect(status.position).toBe(job(state).state === 'waiting' ? 3 : -1);
  if (state !== 'saved') expect(status.line).toBeUndefined();
});
it('old_refusal_stays_in_its_language', () => {
  expect(stateFor('refused').jobs.get(add.id)?.reason).toBe('CODIGO JA CADASTRADO');
});
it('offline changes nothing about what was proven, and says so beside it', () => {
  expect(says(saved, add.id, { offline: true })).toMatchObject({ key: 'saved', offline: true });
  expect(says(stateFor('typing'), add.id, { offline: true })).toMatchObject({ key: 'typing', offline: true });
  expect(says(saved, 'new', { offline: true, waiting: 3 })).toMatchObject({ key: 'waiting_on_phone', waiting: 3, offline: true });
  expect(says(reconnect(saved), add.id).key).toBe('saved_at');
});
it('database_asleep_says_waking', () => {
  expect(says(base, add.id, { databaseAsleep: true }).key).toBe('database_asleep');
  expect(says(base, add.id, { machine: 'starting' }).key).toBe('machine_starting');
  expect(says(base, add.id, { machine: 'wait' }).key).toBe('machine_wait');
});
it('line, power and keyboard have their own keys', () => {
  expect(says(receive(base, { ...event('power-stopped', 'power'), seq: 2 }, 1), add.id).key).toBe('power_cut');
  expect(says(receive(base, { ...event('line-paused', 'line'), seq: 2 }, 1), add.id).key).toBe('line_paused');
  expect(says(receive(base, { ...event('keyboard-other', 'keyboard'), seq: 2 }, 1), add.id).key).toBe('keyboard_taken');
});
it('a cut of the practice copy is said too, and what it kept stays kept', () => {
  const page = (state: 'typing' | 'refused', power: 'stopped' | 'starting' | 'on') => ({ ...initial(add.shopId), power, needSnapshot: false, jobs: new Map([['a', { id: 'a', kind: 'add', state, stateVersion: 1 } as const]]) });
  const key = (...of: Parameters<typeof page>) => says(page(...of), 'a', { mode: 'practice' }).key;
  expect([key('typing', 'stopped'), key('typing', 'starting'), key('typing', 'on'), key('refused', 'stopped')]).toEqual(['power_cut', 'machine_starting', 'typing', 'refused']);
  // It stands still while a person is asked about its power.
  const held = (...of: Parameters<typeof page>) => says({ ...page(...of), paused: true }, 'a', { mode: 'practice' }).key;
  expect([held('typing', 'stopped'), held('typing', 'on'), held('refused', 'on')]).toEqual(['power_cut', 'line_paused', 'refused']);
});

it.each(['cloud', 'practice', 'old_pc'] as const)('only a matching page uses a %s receipt', place => {
  const row = saved.jobs.get(add.id)!;
  const receipt = { ...row.receipt!, place };
  const success = { cloud: 'saved', practice: 'saved_in_browser', old_pc: 'read_back' };
  for (const mode of ['cloud', 'practice', 'old_pc'] as const) {
    const page = answered(base, { ...row, receipt }, { reading: { mode } });
    const status = says(page, add.id, { mode, stored: new Set([add.id]) });
    expect(status.key).toBe(mode === place ? success[mode] : 'unsure');
    if (mode !== place) expect(status.line).toBeUndefined();
  }
  if (place === 'practice') expect(says(answered(base, { ...row, receipt }, { reading: { mode: place } }), add.id, { mode: place }).key).toBe('practice');
});
it.each(JobKind.options)('receipt line for %s comes from this job', kind => {
  const row = saved.jobs.get(add.id)!;
  const receipt = { ...row.receipt!, kind, rowsBefore: 45, rowsAfter: kind === 'edit' ? 45 : kind === 'undo' ? 44 : 46, ...(kind === 'undo' && { fields: [] }) };
  // Undo and restore take the other proofs away, and this is their own.
  const page = answered(base, { ...row, kind, receipt });
  expect(says(page, add.id).line).toEqual(kind === 'add' ? { key: kind, added: 1, unchanged: 45 } : { key: kind });
  const other = { ...receipt, jobId: crypto.randomUUID() };
  expect(says(answered(base, { ...row, kind, receipt: other }), add.id).key).toBe('unsure');
});
it('Saved needs a receipt that agrees with it', () => {
  const row = saved.jobs.get(add.id)!;
  const whole = row.receipt!;
  const name = whole.fields.find((f) => f.key === 'name');
  const rest = whole.fields.filter((f) => f !== name);
  const number = rest.filter((f) => f.key === 'code');
  // The form of a shop that keeps every box from a guest. The number of the record is never one of them.
  const form = { ...customer, fields: customer.fields.map((f) => ({ ...f, hiddenFor: ['guest' as const] })) };
  const hidden = rest.concat(name!).filter((f) => f.key !== 'code').map((f) => f.key);
  const said = (change: Partial<typeof whole>, kind = row.kind, place = whole.place) => {
    const receipt = { ...whole, kind, place, ...change };
    const reading: Reading = { mode: place, ...(change.hidden && { form }) };
    return says(answered(base, { ...row, kind, receipt }, { reading }), add.id, { ...reading, stored: new Set([add.id]) }).key;
  };
  expect(said({})).toBe('saved');
  expect(said({ rowsAfter: whole.rowsBefore }, 'edit')).toBe('saved');
  expect(said({ fields: [{ ...name!, shown: undefined, notSeenOnScreen: true }, ...rest] })).toBe('saved');
  // A role that may not see a field still learns that its entry is in the file.
  expect(said({ hidden, fields: number })).toBe('saved');
  for (const [what, change, kind] of [
    ['no new row', { rowsAfter: whole.rowsBefore }],
    ['no counts of rows', { rowsBefore: undefined, rowsAfter: undefined }],
    ['two new rows', { rowsAfter: whole.rowsBefore! + 2 }],
    ['a change that made a row', {}, 'edit'],
    ['other letters in the file', { fields: [{ ...name!, found: 'MARIA EXAMPL' }, ...rest] }],
    ['nothing in the file', { fields: [{ ...name!, found: undefined }, ...rest] }],
    ['other letters on the screen', { fields: [{ ...name!, shown: 'MARIO EXAMPLE' }, ...rest] }],
    ['no field at all', { fields: [] }],
    ['no number of the new record, also when some are hidden', { hidden, fields: [] }],
    ['other letters in the file, also when some are hidden', { hidden: hidden.filter((key) => key !== 'name'), fields: [{ ...name!, found: 'MARIA EXAMPL' }, ...number] }],
  ] as [string, Partial<typeof whole>, 'edit'?][]) {
    for (const place of ['cloud', 'practice', 'old_pc'] as const) expect(said(change, kind, place), `${what}, ${place}`).toBe('unsure');
  }
});
it('a saved restore takes every other proof away until the next answer', () => {
  const id = crypto.randomUUID();
  const success = job('saved');
  if (success.state !== 'saved') throw Error('fixture');
  const page = receive(saved, { ...success, id, kind: 'restore', seq: 3, headRev: 9,
    receipt: { ...success.receipt, jobId: id, kind: 'restore', rev: 9, sameAsRev: 7 } as ReceiptView }, 2);
  expect(says(page, add.id).key).toBe('refreshing');
});
it('omitting an undone job cannot revive a late receipt', () => {
  const undone = receive(saved, { ...job('undone'), seq: 3, headRev: 9 }, 2);
  const omitted = receive(undone, { ...snapshot, seq: 4, jobs: [], headRev: 9 }, 3);
  expect(says(receive(omitted, { ...job('saved'), seq: 5, headRev: 9 }, 4), add.id).key).not.toBe('saved');
});

it.each([
  ['aws', 'waiting'], ['starting', 'machine_starting'], ['database', 'database_asleep'],
  ['wait', 'machine_wait'], ['practice', 'waiting'], ['old-app', 'old_app'],
] as const)('the door says %s, the page says %s', (answer, key) => {
  const phone = fromDoor(DoorAnswer.parse(recorded('requests/door-answer-' + answer)));
  expect(says(stateFor('waiting'), add.id, phone).key).toBe(key);
});
