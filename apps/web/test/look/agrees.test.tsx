// The old program says it saved, but the receipt does not say the same. Then the phone says "Could not tell",
// and no other part of the page may say, ring, print or tick anything else.
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { atRest, openNow } from '../../src/app/now';
import { phasesOf } from '../../src/app/phases';
import { sccv } from '../../src/app/programs/sccv';
import { hear } from '../../src/app/sounds';
import { newReceipt, printed } from '../../src/desk/roomFacts';
import { job, machine, receiptFor, snapshot } from '../../src/draft-assets/recorded';
import { customer } from '../../src/app/programs/sccv';
import { copiesOf, lastProof } from '../../src/look/desktop/copies';
import { loadWords } from '../../src/words';
import { ID, mine, openPage } from '../app/open-page';

const { t } = await loadWords('en');
const right = receiptFor(ID, mine().send);
const box = (key: string, change: object) => ({ ...right, fields: right.fields.map((f) => (f.key === key ? { ...f, ...change } : f)) });
/** Each of these is one way in which a receipt speaks against Saved. */
const WRONG = [
  ['another name in the file', box('name', { found: 'SOMEBODY ELSE' })],
  ['another name on the screen', box('name', { shown: 'SOMEBODY ELSE' })],
  ['the same letters without a sign', receiptFor(ID, { ...mine().send, name: 'SAMPLE MARIA' })],
  ['a box that was sent and is not there', { ...right, fields: right.fields.filter((f) => f.key !== 'name') }],
  ['a box that was sent and is hidden', { ...right, hidden: ['name'] as string[], fields: right.fields.filter((f) => f.key !== 'name') }],
  ['no number of the new record', { ...right, fields: right.fields.filter((f) => f.key !== 'code') }],
  ['another file', { ...right, file: 'CVBOTHER.DBF' }],
  ['the words of another entry', receiptFor(ID, { ...mine().send, name: 'SOMEBODY ELSE' })],
] as const;

function shop(receipt: typeof right) {
  const store = openNow({ ...atRest(true, [], 0), link: 'open', mine: [mine()] });
  const played: string[] = [];
  const say = machine(store);
  say(snapshot(), job(ID, 'checking'));
  const before = store.get();
  say(job(ID, 'saved', { receipt }));
  hear(before, store.get(), { play: (name) => { played.push(name); }, typed: () => undefined, machine: () => undefined });
  return { now: store.get(), played };
}

const size = (width: number, height: number) => act(() => { Object.assign(window, { innerWidth: width, innerHeight: height }); window.dispatchEvent(new Event('resize')); });
beforeEach(() => size(1440, 900));

describe('a receipt that does not agree', () => {
  it('the right one is printed, rings, ticks its boxes and stands in the windows', () => {
    const { now, played } = shop(right);
    expect(newReceipt(now, new Set())?.jobId).toBe(ID);
    expect(played).toEqual(['saved']);
    expect(phasesOf(now, ID).get('name')).toBe('matched');
    expect(copiesOf(now)).toHaveLength(1);
    expect(lastProof(now, customer)?.jobId).toBe(ID);
  });

  // stories/receipts.json asks what the page says when one arrives all the same.
  it('one without a new row is refused by the contract, before any part of the page hears of it', () => {
    expect(() => shop({ ...right, rowsAfter: right.rowsBefore })).toThrow('an add makes one row more');
  });

  it.each(WRONG)('the printer writes nothing: %s', (_, receipt) => {
    const paper = newReceipt(shop(receipt).now, new Set());
    expect(printed(paper, sccv, t)).toEqual([]);
  });

  it.each(WRONG)('the bell of Saved does not ring: %s', (_, receipt) => {
    expect(shop(receipt).played).toEqual(['refused']);
  });

  it.each(WRONG)('it ticks no box: %s', (_, receipt) => {
    expect([...phasesOf(shop(receipt).now, ID).values()]).not.toContain('matched');
  });

  it.each(WRONG)('it is no copy of the shop files, and no proof: %s', (_, receipt) => {
    const { now } = shop(receipt);
    expect(copiesOf(now)).toEqual([]);
    expect(lastProof(now, customer)).toBeUndefined();
  });

  it.each(WRONG)('the page says one thing in every place: %s', async (_, receipt) => {
    const { hear: tell, container } = await openPage({ entries: [mine()] });
    await tell(job(ID, 'typing'), job(ID, 'saved', { receipt }));
    await act(async () => fireEvent.click(container.querySelector('.last button')!));
    expect(container.querySelector('.answer')!.getAttribute('data-key')).toBe('unsure');
    const line = screen.getByRole('region', { name: 'The line' });
    expect(within(line).getByText('Could not tell')).toBeSeen();
    expect(within(line).queryByText(/^Saved/)).toBeNull();
    expect(line.querySelector('[data-state="saved"]')).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Proof' })).queryAllByRole('row')).toHaveLength(0);
    // The phone asks what became of it, and nothing goes past that question.
    fireEvent.click(screen.getByRole('button', { name: 'Desk' }));
    expect(screen.getByRole('menuitem', { name: 'Power' })).toBeSeen();
    expect(screen.queryByRole('menuitem', { name: 'Add another' })).toBeNull();
  });

  it('an entry of somebody else is measured by its own receipt', () => {
    const other = '0b0b0b0b-42b8-4e89-b572-3596e1c9cede';
    const store = openNow({ ...atRest(true, [], 0), link: 'open' });
    machine(store)(snapshot(), job(other, 'saved', { receipt: { ...box('name', { found: 'X' }), jobId: other } }));
    expect(newReceipt(store.get(), new Set())).toBeUndefined();
  });
});
