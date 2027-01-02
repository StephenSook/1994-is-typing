import { expect, it } from 'vitest';
import { initial, receive, reconnect, signalAge } from '../../src/phone/store';
import { answered, event, snapshot, add } from './recorded';

const fresh = receive(initial(add.shopId), snapshot, 0);
const saved = event('job-saved', 'job');
const undone = event('job-undone', 'job');
const full = event('screen-full', 'screen');
const part = event('screen-part', 'screen');

it('seq_gap_asks_for_snapshot', () => {
  const gap = receive(fresh, saved, 1);
  expect(gap.needSnapshot).toBe(true);
  // The word itself counts. But something was lost, so every answer that is on its way is late.
  expect(gap.jobs.get(add.id)?.state).toBe('saved');
  expect(gap.forAll).toBe(fresh.forAll + 1);
  expect(gap.book.get(add.id)?.version).toBe(saved.stateVersion);
  expect(receive(gap, { ...snapshot, seq: saved.seq + 1, headRev: saved.headRev }, 2).needSnapshot).toBe(false);
});
it('old_fence_is_ignored', () => {
  expect(receive(fresh, { ...saved, seq: 2, fence: fresh.fence - 1 }, 100)).toBe(fresh);
  expect(receive(fresh, { ...snapshot, fence: fresh.fence + 1, seq: 1 }, 10).fence).toBe(fresh.fence + 1);
  expect(receive(fresh, { ...saved, shopId: crypto.randomUUID() }, 20)).toBe(fresh);
});
it('late_success_after_restore_is_not_shown_as_saved', () => {
  const one = receive(fresh, { ...saved, seq: 2 }, 1);
  expect(one.jobs.get(add.id)?.state).toBe('saved');
  const two = receive(one, { ...undone, seq: 3, headRev: 9 }, 2);
  expect(receive(two, { ...saved, seq: 4, headRev: 9 }, 3).jobs.get(add.id)?.state).toBe('undone');
  const late = receive(reconnect(two), { ...snapshot, headRev: 9, jobs: [saved] }, 4);
  expect(late.jobs.get(add.id)?.state).toBe('undone');
  expect(late.headRev).toBe(9);
});
it('repeated seq cannot update the job or the clock', () => {
  const first = receive(fresh, { ...saved, seq: 2 }, 10);
  expect(receive(first, { ...undone, seq: 2 }, 20)).toBe(first);
});
it('a record can arrive ahead of its saved job', () => {
  const checking = receive(fresh, { ...event('job-checking', 'job'), seq: 2 }, 1);
  const ahead = receive(checking, { ...event('record-upsert', 'record'), seq: 3, rev: saved.headRev + 1 }, 2);
  const late = receive(ahead, { ...saved, seq: 4 }, 3);
  // Nothing was lost, so nobody has to send a picture. The book is only as new as the newest word about it.
  expect([late.needSnapshot, late.headRev]).toEqual([false, ahead.headRev]);
  const current = receive(late, { ...snapshot, seq: 5, headRev: ahead.headRev, jobs: [saved] }, 4);
  expect(current.needSnapshot).toBe(false);
  expect(current.jobs.get(add.id)?.state).toBe('saved');
});
it('stale_screen_shows_its_age', () => {
  expect(signalAge(initial(add.shopId), 5)).toBeNull();
  const first = receive(fresh, full, 150);
  expect(signalAge(first, 3150)).toBe(3000);
});
it.each([25, 43, 50] as const)('merges text and colour rows for %i rows', rows => {
  if (!full.full || part.full) throw Error('fixtures');
  const pad = btoa(' '.repeat(80 * rows));
  const first = receive(fresh, { ...full, rows, cells: pad, colours: pad }, 100);
  const second = receive(first, part, 200);
  const row = part.changed[0]!;
  for (const key of ['cells', 'colours'] as const) {
    const offset = 80 * row.row;
    expect(second.screen?.[key].length).toBe(rows * 80);
    expect(second.screen?.[key].slice(offset, offset + 80)).toEqual(Uint8Array.from(atob(row[key]), c => c.charCodeAt(0)));
    expect(second.screen?.[key][offset - 1]).toBe(32);
    expect(first.screen?.[key][offset + 2]).toBe(32);
  }
  expect(second.screen?.cursor).toEqual(part.cursor);
  expect(second.screen?.frame).toBe(part.frame);
});
it('missed_change_asks_for_full_screen', () => {
  if (part.full) throw Error('fixture');
  const first = receive(fresh, full, 1);
  const bad = receive(first, { ...part, baseFrame: 8, frame: 9 }, 2);
  expect(bad.needFullScreen).toBe(true);
  expect(bad.screen).toBe(first.screen);
  expect(receive(bad, { ...full, seq: 4, frame: 10 }, 3).needFullScreen).toBe(false);
  expect(receive(first, { ...part, changed: [{ ...part.changed[0]!, row: 25 }] }, 3).needFullScreen).toBe(true);
});
it('tracks box phases independently, plus keyboard, line and power', () => {
  const start = event('box-started', 'box');
  const one = receive(receive(receive(fresh, full, 1), part, 2), start, 3);
  const two = receive(one, event('box-matched', 'box'), 4);
  const three = receive(two, { ...start, jobId: 'other', seq: 6 }, 5);
  expect(three.boxes.get(start.jobId)?.get(start.key)).toBe('matched');
  expect(three.boxes.get('other')?.get(start.key)).toBe('started');
  const four = receive(three, { ...event('keyboard-mine', 'keyboard'), seq: 7 }, 6);
  expect(four.keyboard?.mine).toBe(true);
  const five = receive(four, { ...event('line-paused', 'line'), seq: 8 }, 7);
  expect(five.paused).toBe(true);
  expect(five.lineReason).toBe('closed_for_today');
  const stopped = receive(five, { ...event('power-stopped', 'power'), seq: 9 }, 8);
  expect(stopped.power).toBe('stopped');
  expect(stopped.needSnapshot).toBe(true);
});
it('the last changed bytes of the file stay on the page', () => {
  const e = event('bytes', 'bytes');
  expect(fresh.bytes).toBeUndefined();
  const next = receive(fresh, { ...e, seq: 2 }, 1);
  expect(next.bytes).toEqual({ file: e.file, at: e.at, hex: e.hex });
  // Another message does not take them away, and a new connection does not either: the file still holds them.
  expect(receive(next, { ...event('box-started', 'box'), seq: 3 }, 2).bytes).toBe(next.bytes);
  expect(reconnect(next).bytes).toBe(next.bytes);
});
it('the highest version of a job is never lost, neither in a gap nor when it comes too late', () => {
  const known = answered(receive(fresh, { ...saved, seq: 2 }, 1), saved);
  const gap = receive(known, { ...undone, seq: 4, headRev: 9 }, 2);
  expect([gap.needSnapshot, gap.book.get(add.id)?.version]).toEqual([true, undone.stateVersion]);
  // Also through two old pictures: what they say is older than the word.
  let old = gap;
  for (const seq of [5, 6]) {
    old = receive(old, { ...snapshot, seq, headRev: saved.headRev, jobs: [saved] }, seq);
    expect([old.jobs.get(add.id)?.state, old.proofs.get(add.id)]).toEqual(['undone', 'gone']);
  }
  const late = receive({ ...fresh, headRev: 20 }, { ...saved, seq: 2 }, 1);
  expect([late.headRev, late.book.get(add.id)?.version]).toEqual([20, saved.stateVersion]);
});
it('an undo or a record that is heard in a gap makes every older picture too old, and takes the proof away', () => {
  const known = answered(receive(fresh, { ...saved, seq: 2 }, 1), saved);
  expect(known.proofs.get(add.id)).toEqual({ at: 1, plain: true });
  const undo = { ...saved, id: crypto.randomUUID(), kind: 'undo' as const, receipt: undefined, seq: 4, headRev: 9 };
  const record = { t: 'record' as const, op: 'upsert' as const, shopId: saved.shopId, fence: saved.fence, seq: 4, rev: 9, formId: 'customer', key: '1', rowVersion: 2, hash: 'a'.repeat(64), values: {} };
  for (const word of [undo, record] as const) {
    const gap = receive(known, word as Parameters<typeof receive>[1], 2);
    // The undo names itself and not the entry that it took back. So that one must not come back as saved.
    const old = receive(gap, { ...snapshot, seq: 5, headRev: saved.headRev, jobs: [saved] }, 3);
    expect([old.needSnapshot, old.headRev, old.proofs.get(add.id)]).toEqual([true, 9, 'gone']);
    expect(receive(old, { ...snapshot, seq: 6, headRev: 9, eventNo: 99, jobs: [] }, 4).asks.has(add.id)).toBe(true);
  }
});
it('what a picture leaves out stays as far as anybody knows, without its proof, and has to be asked', () => {
  const known = answered(receive(fresh, { ...saved, seq: 2 }, 1), saved);
  const picture = receive(known, { ...snapshot, seq: 3, headRev: saved.headRev, eventNo: 99, jobs: [] }, 3);
  expect([picture.jobs.get(add.id)?.state, picture.jobs.get(add.id)?.receipt, picture.proofs.get(add.id), picture.asks.has(add.id)]).toEqual(['saved', undefined, 'gone', true]);
  expect(answered(picture, saved).asks.has(add.id)).toBe(false);
});
it('an entry that a picture of the practice copy does not name is forgotten, and begins again at its first version', () => {
  const job = (state: 'typing' | 'waiting', stateVersion: number) => ({ id: add.id, kind: 'add' as const, state, stateVersion, queuePosition: state === 'waiting' ? 0 : undefined });
  const play = (page: typeof fresh) => [[job('typing', 2)], [], [job('waiting', 1)]].map((jobs, n) => (page = receive(page, { ...snapshot, seq: n + 1, jobs }, n)).jobs.get(add.id)?.state);
  expect(play({ ...initial(add.shopId), local: () => true })).toEqual(['typing', undefined, 'waiting']);
  // The cloud can be asked, so there it stays until an answer comes, and an older word changes nothing.
  expect(play(initial(add.shopId))).toEqual(['typing', 'checking', 'checking']);
});

const no = (reason?: string) => ({ id: add.id, kind: 'add' as const, state: 'refused' as const, stateVersion: 3, ...(reason !== undefined && { reason }) });
const line = (page: typeof fresh, reason?: string) => receive(page, { ...saved, seq: page.seq + 1, ...no(reason), receipt: undefined }, 1);
const told = (page: typeof fresh, reason?: string) => answered(page, no(reason));
const shown = (page: typeof fresh) => { const job = page.jobs.get(add.id)!; return [job.state, job.reason]; };
it.each([['line and line', line, line], ['line and answer', line, told], ['answer and line', told, line], ['answer and answer', told, told]] as const)('a reason that is left out is no second content, and the one that was named stays: %s', (_, one, two) => {
  expect(shown(two(one(fresh), 'CODIGO JA CADASTRADO'))).toEqual(['refused', 'CODIGO JA CADASTRADO']);
  expect(shown(two(one(fresh, 'CODIGO JA CADASTRADO')))).toEqual(['refused', 'CODIGO JA CADASTRADO']);
  expect(shown(two(one(fresh, 'CODIGO JA CADASTRADO'), 'ESTADO INVALIDO'))).toEqual(['unsure', undefined]);
  // A third word is still compared with the first reason that was named.
  expect(shown(two(two(one(fresh, 'CODIGO JA CADASTRADO')), 'ESTADO INVALIDO'))).toEqual(['unsure', undefined]);
});
