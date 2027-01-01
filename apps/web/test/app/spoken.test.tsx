// What a screen reader is told. It speaks the status element when that changes, and nothing around it.
import { act, fireEvent, screen as page, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { box, job, receiptFor } from '../../src/draft-assets/recorded';
import { ID, maria, mine, openPage } from './open-page';

const foot = () => document.querySelector<HTMLElement>('.ph-foot')!;
const spoken = () => within(foot()).getByRole('status');

it('the reason of a refusal is told once, together with the refusal, in the language of the old program', async () => {
  const { hear } = await openPage({ entries: [mine()] });
  fireEvent.click(document.querySelector<HTMLElement>('.last button')!);
  await hear(job(ID, 'refused', { reason: 'CODIGO JA CADASTRADO' }));
  expect(spoken()).toRead(/^The old program said no.*CODIGO JA CADASTRADO$/);
  const all = page.getAllByText('CODIGO JA CADASTRADO');
  expect(all).toHaveLength(1);
  expect(all[0]!.closest('[lang]')!.getAttribute('lang')).toBe('pt');
});

it('what happens to the example is told as the example', async () => {
  const { hear } = await openPage({ entries: [mine(undefined, { sample: true })] });
  await hear(job(ID, 'waiting'), job(ID, 'typing'), box(ID, 'name', 'started'));
  expect(spoken()).toRead(/^Example\. .*is typing/);
  await hear(job(ID, 'checking'));
  expect(spoken()).toRead(/^Example\. /);
});

it('an empty box that must be filled says so, and is called wrong only after our own check', async () => {
  await openPage();
  const must = ['Name', 'Postcode', 'State'].map((name) => page.getByRole('textbox', { name }));
  for (const box of must) {
    expect(box.getAttribute('aria-required')).toBe('true');
    expect(box.getAttribute('aria-invalid')).toBeNull();
    // The browser has an opinion of its own about `required`, and a screen reader says it out loud.
    expect(box.matches(':invalid')).toBe(false);
  }
  expect(document.querySelectorAll('.ph :invalid')).toHaveLength(0);
  expect(page.getByRole('textbox', { name: 'Address' }).getAttribute('aria-required')).not.toBe('true');
  act(() => page.getByRole('button', { name: 'Save' }).click());
  expect(must[0]!.getAttribute('aria-invalid')).toBe('true');
});

describe('the example leaves 6 seconds after it is saved', () => {
  afterEach(() => vi.useRealTimers());
  const open = async () => {
    const { hear } = await openPage({ entries: [mine(maria, { sample: true })] });
    await hear(job(ID, 'typing'), box(ID, 'name', 'started'));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    return () => hear(job(ID, 'saved', { receipt: receiptFor(ID, mine(maria).send) }));
  };
  const pass = () => act(async () => { await vi.advanceTimersByTimeAsync(7000); });
  const turn = () => page.queryByRole('button', { name: 'Your turn' });

  it('when nobody is there', async () => {
    const saved = await open();
    await saved();
    expect(turn()).not.toBeNull();
    await pass();
    expect(turn()).toBeNull();
  });
  it('not when the focus comes into the answer, which is how a screen reader arrives', async () => {
    const saved = await open();
    await saved();
    act(() => turn()!.focus());
    await pass();
    expect(turn()).toHaveKeyboard();
  });
  it('not when the focus was in the answer already', async () => {
    const saved = await open();
    act(() => document.querySelector<HTMLElement>('.ph-foot')!.focus());
    await saved();
    await pass();
    expect(turn()).not.toBeNull();
  });
  it('a focus somewhere else on the page does not hold it', async () => {
    const saved = await open();
    await saved();
    act(() => document.querySelector<HTMLElement>('.bar button')!.focus());
    await pass();
    expect(turn()).toBeNull();
  });
});
