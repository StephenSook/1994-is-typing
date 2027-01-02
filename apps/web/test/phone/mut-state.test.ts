import { expect, it } from 'vitest';
import { DoorAnswer } from '@1994/contract';
import { fromDoor } from '../../src/phone/door';
import { says } from '../../src/phone/says';
import { initial, receive, reconnect } from '../../src/phone/store';
import { fits } from '../../src/phone/match';
import { add, answered, event, recorded, snapshot } from './recorded';

const first = receive(initial(add.shopId), snapshot, 0);
const saved = event('job-saved', 'job');
if (saved.state !== 'saved') throw Error('fixture');

it('an older picture of the same book cannot clear a check in progress', () => {
  const checking = receive(first, { ...event('job-checking', 'job'), seq: 2 }, 1);
  const old = receive(checking, { ...snapshot, seq: 3, eventNo: snapshot.eventNo - 1, jobs: [] }, 2);
  expect(says(old, add.id).key).toBe('checking');
  expect(old.needSnapshot).toBe(true);
});

it('a message and a picture that say saved prove nothing, and the answer does', () => {
  const gap = receive(first, saved, 1);
  const named = receive(gap, { ...snapshot, seq: saved.seq + 1, jobs: [saved], headRev: saved.headRev }, 2);
  expect([gap, named, answered(named, saved)].map((page) => says(page, add.id).key)).toEqual(['checking', 'checking', 'saved']);
});

it('a picture that does not name a proven job takes the proof away until the next answer', () => {
  const known = answered(receive(first, { ...saved, seq: 2 }, 1), saved);
  const gone = receive(known, { ...snapshot, headRev: saved.headRev, jobs: [], seq: 3 }, 2);
  const again = receive(gone, { ...saved, seq: 4 }, 3);
  expect([known, gone, again, answered(again, saved)].map((page) => says(page, add.id).key)).toEqual(['saved', 'refreshing', 'refreshing', 'saved']);
});

it('the same word once more takes nothing away from an answer, and a hole does', () => {
  const known = answered(receive(first, { ...saved, seq: 2 }, 1), saved);
  const same = receive(known, { ...saved, seq: 3 }, 2);
  expect([same.proofs.get(add.id), same.jobs.get(add.id)?.receipt]).toEqual([{ at: 1, plain: true }, saved.receipt]);
  const hole = receive(known, { t: 'here', shopId: add.shopId, fence: saved.fence, seq: 4 } as never, 2);
  expect([hole.forAll, hole.proofs.get(add.id), hole.jobs.get(add.id)?.receipt]).toEqual([known.forAll + 1, 'gone', undefined]);
});

it('a fresh connection needs a full screen even when the frame numbers match', () => {
  const screen = receive(first, event('screen-full', 'screen'), 1);
  const back = receive(reconnect(screen), snapshot, 2);
  const patch = receive(back, { ...event('screen-part', 'screen'), seq: 2 }, 3);
  expect(patch.needFullScreen).toBe(true);
  expect(patch.screen?.frame).toBe(screen.screen?.frame);
});

it('what was heard last stays visible offline and during a reconnect', () => {
  const offline = { offline: true };
  const checking = receive(first, { ...event('job-checking', 'job'), seq: 2 }, 1);
  const typing = receive(first, { ...event('job-typing', 'job'), seq: 2 }, 1);
  expect(says(checking, add.id, offline)).toMatchObject({ key: 'checking', offline: true });
  expect(says(reconnect(checking), add.id, offline).key).toBe('checking');
  expect(says(reconnect(typing), add.id, offline).key).toBe('typing');
});

it('a machine that stops or starts changes nothing about what was proven, and an entry on its way waits for it', () => {
  const page = answered(receive(first, { ...saved, seq: 2 }, 1), saved);
  const typing = receive(first, { ...event('job-typing', 'job'), seq: 2 }, 1);
  for (const [power, key] of [['stop_asked', 'power_cut'], ['starting', 'machine_starting']] as const) expect([page, typing].map((of) => says({ ...of, power }, add.id).key)).toEqual(['saved', key]);
});

it.each(['waiting', 'checking'])('a cut in practice interrupts %s', state => {
  const page = receive(first, { ...event('job-' + state, 'job'), seq: 2 }, 1);
  expect(says({ ...page, power: 'stopped' }, add.id, { mode: 'practice' }).key).toBe('power_cut');
});

it.each([['practice', 'practice'], ['old-pc', 'read_back']] as const)('the %s door cannot give a cloud save', (source, key) => {
  const phone = fromDoor(DoorAnswer.parse(recorded('requests/door-answer-' + source)));
  const place: 'practice' | 'old_pc' = source === 'practice' ? 'practice' : 'old_pc';
  const job = { ...saved, receipt: { ...saved.receipt!, place } } as const;
  const picture = { ...snapshot, seq: 2, headRev: saved.headRev, jobs: [job] };
  // Only the code that opened a local line can say so. Out of the cloud the same words prove nothing.
  expect(says(receive({ ...first, local: (one) => fits(one, { mode: place }) }, picture, 1), add.id, phone).key).toBe(key);
  expect(says(receive(first, picture, 1), add.id, phone).key).toBe('checking');
  expect(says(answered(receive(first, picture, 1), job), add.id, phone).key).toBe('unsure');
});

it('an older waiting job cannot move the person back in the queue', () => {
  const waiting = event('job-waiting', 'job');
  const moved = receive(first, { ...snapshot, seq: 2, jobs: [{ ...waiting, stateVersion: 2, queuePosition: 0 }] }, 1);
  expect(says(receive(moved, { ...waiting, seq: 3 }, 2), add.id).position).toBe(1);
});

it('a new machine has to send its picture first, and until then Saved has its time', () => {
  const changed = receive(answered(first, saved), { ...saved, seq: 2, fence: snapshot.fence + 1 }, 1);
  expect([changed.needSnapshot, changed.live, says(changed, add.id).key]).toEqual([true, false, 'saved_at']);
});

it('a save may arrive just after its own record', () => {
  const record = receive(first, { ...event('record-upsert', 'record'), seq: 2, rev: saved.headRev }, 1);
  expect(says(answered(receive(record, { ...saved, seq: 3 }, 2), saved), add.id).key).toBe('saved');
});

it('a practice page with no entry has nothing to interrupt', () => {
  expect(says(first, 'new', { mode: 'practice' }).key).toBe('practice');
});

it('a refusal and a save under one version: nobody can tell', () => {
  const refused = receive(first, { ...event('job-refused', 'job'), seq: 2, stateVersion: saved.stateVersion }, 1);
  expect(says(receive(refused, { ...saved, seq: 3 }, 2), add.id).key).toBe('unsure');
});
