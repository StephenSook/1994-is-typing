// Whose answers are these? Every path of up to four steps through the page, next to a small table that says what has to be there after each.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { DoctorAnswer } from '../../src/setup/doctor.worker';
import type { Reader } from '../../src/setup/reader';
import type { Sample } from '../../src/setup/samples';
import { useShop } from '../../src/setup/shop';
import { folderWith, whole } from './fake-reader';

afterEach(cleanup);
/** What the page shows: whose folder it is, and the maker that was typed for it. `who` is empty before there was a folder. */
interface Now { who: '' | 'A' | 'B' | 'sample'; state: 'none' | 'reading' | 'read' | 'problem'; text: string }
interface Model { now: Now; mine?: Now }
const nothing = (): Now => ({ who: '', state: 'none', text: '' });
/** An own folder takes only what was typed before there was any folder. What was typed for another one goes. */
const own = (who: 'A' | 'B') => ({ now, mine }: Model): Model => { const old = mine ?? now; return { now: { who, state: 'reading', text: old.who ? '' : old.text } }; };
const TABLE: Record<string, (m: Model) => Model> = {
  A: own('A'),
  B: own('B'),
  sample: ({ now, mine }) => ({ now: { who: 'sample', state: 'reading', text: '' }, mine: mine ?? now }),
  'is read': (m) => (m.now.state === 'reading' ? { ...m, now: { ...m.now, state: 'read' } } : m),
  fails: (m) => (m.now.state === 'reading' ? { ...m, now: { ...m.now, state: 'problem', text: '' } } : m),
  // Without a sample, all that belonged to the folder goes with it. Behind a sample, a folder that was still being read is let go, and its answers stay.
  'take out': ({ now, mine }) => (now.state === 'none' ? { now, mine } : { now: mine ? { ...mine, state: mine.state === 'reading' ? 'none' : mine.state } : nothing() }),
  'start again': () => ({ now: nothing() }),
};
const STEPS = Object.keys(TABLE);
const paths = (n: number): string[][] => (n ? paths(n - 1).flatMap((path) => STEPS.map((step) => [...path, step])) : [[]]);

it('answers only ever belong to the folder that they were given for', async () => {
  const all = paths(4);
  const wrong: string[] = [];
  const seen = new Set<string>();
  for (const path of all) {
    let give: (a: DoctorAnswer) => void = () => { /* nothing is asked yet */ };
    const reader: Reader = { ask: () => ({ answer: new Promise((done) => { give = done; }), stop() { /* let go */ }, leave() { /* let go */ } }) };
    const { result, unmount } = renderHook(() => useShop(reader));
    let model: Model = { now: nothing() };
    const type = (text: string) => { act(() => { result.current.tellOwner({ maker: text }); }); model = { ...model, now: { ...model.now, text } }; };
    type('before any folder');
    for (const [i, step] of path.entries()) {
      const { chooseFolder, takeOut, startAgain, shop } = result.current;
      await act(async () => {
        if (step === 'A' || step === 'B' || step === 'sample') void chooseFolder(() => Promise.resolve([{ path: `${step}/A.EXE` }]), step === 'sample' ? { id: 'fluxo' } as Sample : undefined);
        else if (step === 'is read') give(folderWith(whole) as DoctorAnswer);
        else if (step === 'fails') give({ problem: 'cannotRead' });
        else if (step === 'take out') { if (shop.folder.state !== 'none') takeOut('folder'); }
        else startAgain();
        for (let n = 0; n < 6; n++) await Promise.resolve();
      });
      model = TABLE[step]!(model);
      const now = result.current.shop;
      const got = `${now.folder.state} "${now.owner.maker}"`;
      const want = `${model.now.state} "${model.now.text}"`;
      if (got !== want) wrong.push(`${path.slice(0, i + 1).join(' > ')}: ${got}, not ${want}`);
      seen.add(`${model.now.who} ${model.now.state} ${model.mine?.who ?? ''}`);
      type(`${i} for ${model.now.who || 'nobody'}`);
    }
    unmount();
  }
  expect([...new Set(wrong)].slice(0, 20)).toEqual([]);
  expect(all).toHaveLength(STEPS.length ** 4);
  // Nothing, mine on its way, mine read, a sample over each of them, mine again, and another one.
  for (const state of ['A reading ', 'A read ', 'sample reading ', 'sample reading A', 'sample read A', 'A none ', 'B reading ']) expect([...seen], state).toContain(state);
}, 120_000);
