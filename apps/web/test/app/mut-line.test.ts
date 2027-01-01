import { expect, it, vi } from 'vitest';
import type { Mine } from '../../src/session';
import { phone, table, waitingJob } from './real-line';
import { event } from '../phone/recorded';

const entry = (shopId: string): Mine => ({
  shopId, id: crypto.randomUUID(), formId: 'customer', formVersion: 1, kind: 'add', values: { name: 'JO' }, send: { name: 'JO' },
});

it('after a reload only the unsent entry goes out, never the example or one already taken', async () => {
  const { open, opened, sentTo } = phone();
  const first = open();
  await first.is('busy');
  const shopId = opened[0]!;
  const pending = entry(shopId);
  first.session.remember(pending);
  first.session.remember({ ...entry(shopId), sample: true });
  first.session.remember({ ...entry(shopId), taken: true });
  first.session.remember({ ...entry(shopId), refused: true });
  first.line.close();
  const back = open();
  try {
    await back.is('busy');
    expect(sentTo()).toEqual([{ id: pending.id, kind: 'add', shopId }]);
  } finally { back.line.close(); }
});

it('keep mine uses the current version of the exact record, never a nearby result', async () => {
  const { open, opened, others, calls } = phone({ computer: true });
  const { line, hear } = open();
  try {
    await hear(table([], 1));
    await expect(line.keepMine(entry(opened[0]!))).rejects.toThrow('Only a change');
    const row = { key: '12', rowVersion: 1, seenHash: 'a'.repeat(64) };
    const edit = { ...entry(opened[0]!), kind: 'edit' as const, row };
    const other = { formId: edit.formId, rev: 2, key: '120', rowVersion: 2, hash: 'b'.repeat(64), copy: 'c'.repeat(64), values: {} };
    const current = { ...other, key: row.key, rowVersion: 2, hash: 'd'.repeat(64) };
    others.find_records = async () => [other];
    await expect(line.keepMine(edit)).rejects.toThrow('The record is gone');
    expect(calls.some(([name]) => name === 'keep_mine')).toBe(false);
    others.find_records = async () => [other, current];
    others.keep_mine = async args => waitingJob({ id: String(args.request_id), kind: 'edit' });
    // Without a receipt of a change it may as well be somebody else who has that number now.
    await expect(line.keepMine(edit)).rejects.toMatchObject({ row: current });
    expect(calls.some(([name]) => name === 'keep_mine')).toBe(false);
    const id = crypto.randomUUID();
    await hear(table([{ id, kind: 'edit', state: 'saved', stateVersion: 4, receipt: { jobId: id, place: 'cloud', kind: 'edit', rev: 2, device: 'phone', ms: 1, fields: [], hidden: true } as never }], 2));
    await line.keepMine(edit);
    expect(calls.find(([name]) => name === 'keep_mine')?.[1]).toMatchObject({ job_id: edit.id, row_version: 2, seen_hash: current.hash });
  } finally { line.close(); }
});

it('a lost restore reply is checked under the original number before repeating it', async () => {
  const { open, opened, others, database, calls } = phone({ computer: true });
  const { line, hear, now } = open();
  try {
    await hear(table([], 7));
    const question = { kind: 'restore', shopId: opened[0]!, mode: 'cloud', epoch: now.get().epoch ?? 0, fence: 2, head: 7, target: '4' } as const;
    others.restore_copy = async () => { throw { status: 503 }; };
    await expect(line.restore(question)).rejects.toThrow();
    const first = calls.find(([name]) => name === 'restore_copy')![1].request_id;
    database.read_job = async () => null;
    others.restore_copy = async args => waitingJob({ id: String(args.request_id), kind: 'restore' });
    await line.restore(question);
    expect(calls.filter(([name]) => name === 'read_job' || name === 'restore_copy')
      .map(([name, args]) => [name, args.request_id ?? args.job_id]))
      .toEqual([['restore_copy', first], ['read_job', first], ['restore_copy', first]]);
  } finally { line.close(); }
});

it('a new queue position counts at the same version and an older version cannot replace it', async () => {
  const { open, database, opened } = phone();
  const { line, is, session, now } = open();
  try {
    await is('busy');
    const mine = { ...entry(opened[0]!), taken: true };
    session.remember(mine);
    for (const [stateVersion, queuePosition] of [[2, 3], [2, 1], [1, 4]] as const) {
      database.read_job = async () => ({ ...waitingJob(mine), stateVersion, queuePosition });
      await line.read(mine.id);
    }
    expect(now.get().answers.get(mine.id)?.queuePosition).toBe(1);
    expect(session.mine()[0]?.taken).toBe(true);
  } finally { line.close(); }
});

it('a clear refusal is remembered, then checked when the machine reports the entry', async () => {
  const { open, database, opened } = phone({ computer: true });
  const { line, hear, session, save } = open();
  try {
    await hear(table([], 1));
    const mine = entry(opened[0]!);
    database.add_job = async () => { throw { status: 400 }; };
    await save(mine);
    await vi.waitFor(() => expect(session.mine()[0]?.refused).toBe(true));
    database.read_job = async () => waitingJob(mine);
    await hear(table([waitingJob(mine)], 1, 2));
    await vi.waitFor(() => expect(session.mine()[0]?.taken).toBe(true));
    expect(session.mine()[0]?.refused).toBeUndefined();
  } finally { line.close(); }
});

it('an unclear reply cannot mark an entry as refused', async () => {
  const { open, database, opened } = phone();
  const { line, is, save, session, now } = open();
  try {
    await is('busy');
    const mine = entry(opened[0]!);
    database.add_job = async () => ({});
    database.read_job = async () => ({});
    await save(mine);
    await vi.waitFor(() => expect(now.get().failed.has(mine.id)).toBe(true));
    expect(session.mine()[0]?.refused).toBeUndefined();
    expect(session.mine()[0]?.tried).toBe(true);
  } finally { line.close(); }
});

it('the phone cannot promise to wait when there is no room for an offline tap', async () => {
  const { open, full } = phone();
  const { line } = open();
  try {
    full.of = () => true;
    await expect(line.send(entry(crypto.randomUUID()))).rejects.toMatchObject({ name: 'QuotaExceededError' });
  } finally { line.close(); }
});

it('a normal update of the same shop does not end it or send the entry back for checking', async () => {
  const { open, opened } = phone({ computer: true });
  const { line, hear, session, now } = open();
  try {
    await hear(table([], 1));
    const mine = entry(opened[0]!);
    session.remember({ ...mine, taken: true });
    window.dispatchEvent(new StorageEvent('storage', { key: '1994:mine' }));
    window.dispatchEvent(new StorageEvent('storage', { key: '1994:shop' }));
    await hear(table([waitingJob(mine)], 1, 2));
    expect(now.get().link).toBe('open');
    expect(session.mine()[0]?.taken).toBe(true);
  } finally { line.close(); }
});

it('an entry already tried before reload is read before any new send', async () => {
  const { open, opened, database, sentTo } = phone();
  const first = open();
  await first.is('busy');
  const mine = entry(opened[0]!);
  first.session.remember({ ...mine, tried: true });
  first.line.close();
  database.read_job = async () => waitingJob(mine);
  const back = open();
  try {
    await vi.waitFor(() => expect(back.session.mine()[0]?.taken).toBe(true));
    expect(sentTo()).toEqual([]);
  } finally { back.line.close(); }
});

it('an entry that the shop had and does not find is "could not tell", and a read for another shop is refused', async () => {
  const { open, opened, calls } = phone();
  const { line, session, is } = open();
  try {
    await is('busy');
    const mine = entry(opened[0]!);
    session.remember({ ...mine, taken: true });
    expect(await line.read(mine.id)).toBe(false);
    expect(session.mine()[0]).toMatchObject({ gone: true, tried: true });
    expect(session.mine()[0]?.refused).toBeUndefined();
    // One that only went out, and that the shop never named, is not there.
    session.remember({ ...mine, tried: true });
    expect(await line.read(mine.id)).toBe(false);
    expect(session.mine()[0]).toMatchObject({ refused: true });
    const other = entry(crypto.randomUUID());
    session.remember(other);
    await expect(line.read(other.id)).rejects.toThrow('That shop has ended');
    expect(calls.filter(([name]) => name === 'read_job')).toHaveLength(2);
  } finally { line.close(); }
});

it('a saved answer for an unchanged book needs only one read', async () => {
  const { open, database } = phone({ computer: true });
  const { line, hear, now } = open();
  try {
    const job = event('job-saved', 'job');
    if (job.state !== 'saved') throw Error('fixture');
    const { id, kind, state, stateVersion, receipt } = job;
    await hear(table([], job.headRev));
    database.read_job = vi.fn().mockResolvedValueOnce({ id, kind, state, stateVersion, receipt }).mockResolvedValue(null);
    expect(await line.read(id)).toBe(true);
    expect(now.get().answers.get(id)?.receipt).toEqual(receipt);
    expect(database.read_job).toHaveBeenCalledOnce();
  } finally { line.close(); }
});

it('a late queue position belongs only to the shop that was asked', async () => {
  const { open, database, opened } = phone();
  const { line, is, end, now } = open();
  try {
    await is('busy');
    const mine = entry(opened[0]!);
    let finish!: () => void;
    const delayed = new Promise<void>(resolve => { finish = resolve; });
    database.read_job = async () => { await delayed; return waitingJob(mine); };
    const answer = line.read(mine.id);
    await end();
    line.again();
    await is('busy');
    finish();
    await answer;
    expect(now.get().answers.has(mine.id)).toBe(false);
  } finally { line.close(); }
});

it('an open tab delivers a tap left behind by a closed tab', async () => {
  const { open, opened, sentTo } = phone();
  const { line, is, session, look } = open();
  try {
    await is('busy');
    const mine = entry(opened[0]!);
    session.remember(mine);
    session.wait(mine);
    await look();
    expect(sentTo()).toEqual([{ id: mine.id, shopId: mine.shopId, kind: mine.kind }]);
  } finally { line.close(); }
});

it('a tap for an ended shop leaves the waiting list and cannot be read there', async () => {
  const { open, opened, sentTo } = phone();
  const { line, is, end, session, save } = open();
  try {
    await is('busy');
    const mine = entry(opened[0]!);
    await end();
    await save(mine);
    expect(session.waiting()).toEqual([]);
    expect(sentTo()).toEqual([]);
    await expect(line.read(mine.id)).rejects.toThrow('That shop has ended');
  } finally { line.close(); }
});

it('a tap stays on the phone when another tab has removed the shop', async () => {
  const { open, opened, sentTo } = phone();
  const { line, is, session, save } = open();
  try {
    await is('busy');
    const mine = entry(opened[0]!);
    session.forgetShop(mine.shopId!);
    await save(mine);
    expect(sentTo()).toEqual([]);
    expect(session.toGo(mine.shopId)).toBe(1);
  } finally { line.close(); }
});
