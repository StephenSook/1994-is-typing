import { expect, it, vi } from 'vitest';
import { atRest, openNow, type Now } from '../../src/app/now';
import { hear } from '../../src/app/sounds';
import { machineOf, silence } from '../../src/desk/machine';
import { box, job, machine, receiptFor, screen, snapshot } from '../../src/draft-assets/recorded';
import { doubtful, initial } from '../../src/phone/page';
import { answer, receive, reconnect } from '../../src/phone/store';
import { ID, mine } from './open-page';

function talk() {
  const store = openNow({ ...atRest(true, [mine()], 0), link: 'opening' });
  const say = machine(store);
  const player = { play: vi.fn(), typed: vi.fn(), machine: vi.fn() };
  const step = (...events: Parameters<typeof say>) => { for (const event of events) { const before = store.get(); say(event); hear(before, store.get(), player); } };
  const played = () => player.play.mock.calls.map(([name]) => name as string);
  return { store, step, player, played };
}

it('the computer is on only while there is a picture of it', () => {
  const { store, step } = talk();
  expect(machineOf(atRest(false, [], 0))).toBe('none');
  expect(machineOf(store.get())).toBe('starting');
  step(snapshot(), screen('main-menu'));
  expect(machineOf(store.get())).toBe('on');
  expect(machineOf({ ...store.get(), cut: 'asked' })).toBe('on');
  expect(machineOf({ ...store.get(), cut: 'stopped' })).toBe('off');
  expect(machineOf({ ...store.get(), cut: 'starting' })).toBe('starting');
});

it('a picture is called old sooner while the program types', () => {
  const { store, step } = talk();
  step(snapshot(), screen('main-menu'));
  expect([silence(store.get(), undefined), silence(store.get(), 5), silence(store.get(), 31)]).toEqual([undefined, undefined, 31000]);
  step(job(ID, 'typing'));
  expect(silence(store.get(), 5)).toBe(5000);
});

it('the last picture of a line that is dead never stands there as if it were live: it is called old at once', () => {
  const { store, step } = talk();
  step(snapshot(), screen('main-menu'));
  const page = store.get().page!;
  expect(silence({ ...store.get(), page }, 3)).toBeUndefined();
  for (const dead of [reconnect(page), doubtful(page)]) {
    expect(machineOf({ ...store.get(), link: 'opening', page: dead })).toBe('on');
    // A line that is there again within the same second does not make it blink.
    expect([0, 1, 3].map((s) => silence({ ...store.get(), page: dead }, s))).toEqual([undefined, 1000, 3000]);
  }
  // The copy in this browser has no line that can die.
  expect(silence({ ...store.get(), page: doubtful(page), phone: { mode: 'practice' } }, 3)).toBeUndefined();
});

it('each sound belongs to a real thing, and Saved rings only with a receipt', () => {
  const { step, played, player } = talk();
  step(snapshot(), screen('main-menu'));
  expect(played()).toEqual([]);
  step(job(ID, 'waiting'), job(ID, 'typing'), box(ID, 'name', 'started'), screen('name-key-01'));
  expect(played()).toEqual(['slip']);
  expect(player.typed).toHaveBeenCalled();
  step(job(ID, 'checking'), { t: 'bytes', file: 'CVBCLIEN.DBF', at: 1, hex: '53' }, job(ID, 'saved', { receipt: receiptFor(ID, mine().send) }));
  expect(played()).toEqual(['slip', 'disk', 'saved']);
});

it('a message of the shop does not ring, its answer does once, and the same answer again after a new picture does not', () => {
  const { store, player, played } = talk();
  const turn = (page: Now['page']) => { const before = store.get(); store.set({ page }); hear(before, store.get(), player); };
  const saved = { ...job(ID, 'saved', { receipt: receiptFor(ID, mine().send) }) };
  const told = { ...saved, shopId: 'cloud', rightsVersion: 1 };
  const cloud = receive({ ...initial('cloud'), own: () => true }, { ...snapshot(), rightsVersion: 1, shopId: 'cloud', fence: 1, seq: 1 } as never, 1);
  turn(cloud);
  turn(receive(cloud, { ...saved, shopId: 'cloud', fence: 1, seq: 2 } as never, 1));
  expect(store.get().page!.jobs.get(ID)?.state).toBe('saved');
  expect(played()).toEqual([]);
  turn(answer(store.get().page!, told as never, { at: 5, fits: true }));
  expect(played()).toEqual(['saved']);
  turn(receive(store.get().page!, { ...snapshot(), rightsVersion: 1, headRev: 9, eventNo: 9, jobs: [saved], shopId: 'cloud', fence: 1, seq: 3 } as never, 1));
  expect(store.get().page!.proofs.get(ID)).toBe('gone');
  turn(answer(store.get().page!, told as never, { at: 6, fits: true }));
  expect(played()).toEqual(['saved']);
});

it('the power sound waits for the real answer', () => {
  const { store, step, player, played } = talk();
  step(snapshot(), screen('main-menu'));
  const turn = (change: Partial<Now>) => { const before = store.get(); store.set(change); hear(before, store.get(), player); };
  turn({ cut: 'asked' });
  expect(played()).toEqual([]);
  turn({ cut: 'stopped' });
  turn({ cut: 'starting' });
  turn({ cut: 'ready' });
  expect(played()).toEqual(['power-cut', 'power-back']);
});

it('a page that comes back hears nothing about the time it was away', () => {
  const { step, played } = talk();
  step(snapshot([{ id: ID, kind: 'add', state: 'saved', stateVersion: 9, receipt: { ...receiptFor(ID, mine().send), rev: 1 } }]));
  expect(played()).toEqual([]);
});

it('ending the desk stops the sound subscriber and its mute timer', async () => {
  const { openSounds } = await import('../../src/app/sounds');
  const store = openNow(atRest(true, [], 0));
  const read = vi.spyOn(store, 'get');
  vi.useFakeTimers();
  try {
    const sounds = openSounds(store);
    store.set({ link: 'opening' });
    expect(read).toHaveBeenCalledTimes(2);
    sounds.mute(true);
    expect(vi.getTimerCount()).toBe(1);
    sounds.end();
    store.set({ link: 'open' });
    expect.soft(read).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});
