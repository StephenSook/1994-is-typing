// What a screen reader is told. It speaks the status element when that changes, and nothing around it.
import { act, fireEvent, screen as page, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { box, job, receiptFor, screen, screenNames } from '../../src/draft-assets/recorded';
import { ID, maria, mine, openPage } from './open-page';

const OTHER = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e03';
const foot = () => document.querySelector<HTMLElement>('.ph-foot')!;
const spoken = () => document.querySelector<HTMLElement>('.ph > [role="status"]')!;

const LATER = { timeout: 3000 };
const until = (words: string | RegExp) => vi.waitFor(() => expect(spoken()).toRead(words), LATER);

it('the reason of a refusal is told together with the refusal, in the language of the old program', async () => {
  const { hear } = await openPage({ entries: [mine()] });
  fireEvent.click(document.querySelector<HTMLElement>('.last button')!);
  await hear(job(ID, 'refused', { reason: 'CODIGO JA CADASTRADO' }));
  await until(/^The old program said no.*CODIGO JA CADASTRADO$/);
  expect(within(spoken()).getByText('CODIGO JA CADASTRADO').getAttribute('lang')).toBe('pt');
  // What is seen names the language too.
  expect(within(foot()).getByText('CODIGO JA CADASTRADO').closest('[lang]')!.getAttribute('lang')).toBe('pt');
});

it('what happens to the example is told as the example', async () => {
  const { hear } = await openPage({ entries: [mine(undefined, { sample: true })] });
  await hear(job(ID, 'waiting'), job(ID, 'typing'), box(ID, 'name', 'started'));
  await until(/^Example\. .*is typing/);
  await hear(job(ID, 'checking'));
  await until(/^Example\. (?!.*typing)/);
});

it('there is one place for what is said. It stands there before the first tap and after every other one, and nothing beside it speaks', async () => {
  const { hear } = await openPage({ entries: [mine()] });
  const place = spoken();
  const only = () => { expect(spoken()).toBe(place); expect(foot().querySelector('[role="status"], [role="alert"], [aria-live]')).toBeNull(); };
  only();
  fireEvent.click(document.querySelector<HTMLElement>('.last button')!);
  only();
  await hear(job(ID, 'refused', { reason: 'X' }));
  only();
  fireEvent.click(page.getByRole('button', { name: 'Change it' }));
  only();
});

it('a word comes after the keyboard has moved, one that was gone again is not said, and each one stays long enough to be heard', async () => {
  const { hear } = await openPage({ entries: [mine()] });
  const place = spoken();
  const heard: [words: string, at: number][] = [];
  const watch = new MutationObserver(() => heard.push([place.textContent!, performance.now()]));
  watch.observe(place, { childList: true, subtree: true, characterData: true });
  const tapped = performance.now();
  fireEvent.click(document.querySelector<HTMLElement>('.last button')!);
  expect(foot()).toHaveKeyboard();
  await hear(job(ID, 'waiting'));
  await hear(job(ID, 'typing'));
  await until(/is typing/);
  await hear(job(ID, 'checking'));
  await vi.waitFor(() => expect(spoken().textContent).not.toMatch(/is typing/), LATER);
  watch.disconnect();
  expect(heard.map(([words]) => words)).toHaveLength(2);
  expect(heard[0]![1] - tapped).toBeGreaterThan(200);
  expect(heard[1]![1] - heard[0]![1]).toBeGreaterThan(900);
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

it('what is missing is said after the keyboard came to the box, once for each tap on Save', async () => {
  await openPage();
  const place = spoken();
  const heard: string[] = [];
  const watch = new MutationObserver((all) => { for (const { addedNodes } of all) for (const node of addedNodes) heard.push(node.textContent!); });
  watch.observe(place, { childList: true });
  const save = () => act(async () => page.getByRole('button', { name: 'Save' }).click());
  await save();
  const name = page.getByRole('textbox', { name: 'Name' });
  expect(name).toHaveKeyboard();
  expect(heard).toEqual([]);
  await until(/^Fill in .?Name/);
  // The box itself does not say it a second time.
  expect(name.getAttribute('aria-describedby')).toBeNull();
  await save();
  await vi.waitFor(() => expect(heard).toHaveLength(2), LATER);
  expect(heard[1]).toBe(heard[0]);
  expect(spoken()).toBe(place);
  watch.disconnect();
});

it('after Save the keyboard goes to a place with a name of its own, so the same words come each time', async () => {
  const { hear } = await openPage({ entries: [mine()] });
  fireEvent.click(document.querySelector<HTMLElement>('.last button')!);
  expect(foot()).toHaveKeyboard();
  for (const state of ['waiting', 'typing', 'checking'] as const) {
    await hear(job(ID, state));
    expect([foot().getAttribute('role'), foot().getAttribute('aria-label')]).toEqual(['group', 'What just happened']);
  }
});

it('the old screen tells nothing of its own while the program types, and its words are there for who goes to them', async () => {
  const { hear } = await openPage({ entries: [mine()] });
  const said = new Set<string>();
  const shown = new Set<string>();
  // The words follow the picture a moment later. So each picture is waited for, before anybody looks at what was told.
  for (const name of screenNames.filter((n) => n !== 'main-menu').slice(0, 4)) {
    const before = document.querySelector('.crt-words')!.textContent;
    await hear(screen(name));
    await vi.waitFor(() => expect(document.querySelector('.crt-words')!.textContent).not.toBe(before), { timeout: 4000 });
    shown.add(document.querySelector('.crt-words')!.textContent!);
    for (const el of document.querySelectorAll('.crt-say')) said.add(el.textContent!);
  }
  expect(shown.size).toBe(4);
  expect([...said]).toEqual(['']);
});

describe('the example leaves 6 seconds after it is saved and a hand was seen', () => {
  afterEach(() => vi.useRealTimers());
  const open = async () => {
    const opened = await openPage({ entries: [mine(maria, { sample: true })] });
    await opened.hear(job(ID, 'typing'), box(ID, 'name', 'started'));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    return { ...opened, saved: () => opened.hear(job(ID, 'saved', { receipt: receiptFor(ID, mine(maria).send) })) };
  };
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const turn = () => page.queryByRole('button', { name: 'Your turn' });
  const HANDS = { 'a pointer that moves': fireEvent.pointerMove, 'a wheel': fireEvent.wheel };

  it.each(Object.entries(HANDS))('%s before it was saved', async (_, hand) => {
    const { saved } = await open();
    hand(document.body);
    await saved();
    await pass(5900);
    expect(turn()).not.toBeNull();
    await pass(200);
    expect(turn()).toBeNull();
    expect(page.getByRole('button', { name: 'Save' })).toBeSeen();
  });
  it('a touch before it was saved', async () => {
    const { saved } = await open();
    fireEvent.pointerDown(document.body, { pointerType: 'touch' });
    await saved();
    await pass(6100);
    expect(turn()).toBeNull();
  });
  it('a hand that comes much later starts the 6 seconds, and more of it does not start them again', async () => {
    const { saved } = await open();
    await saved();
    await pass(60000);
    expect(turn()).not.toBeNull();
    fireEvent.pointerMove(document.body);
    await pass(3000);
    fireEvent.pointerMove(document.body);
    await pass(3100);
    expect(turn()).toBeNull();
  });
  it('without a hand it stays until "Your turn", also when the page scrolls by itself', async () => {
    const { saved } = await open();
    await saved();
    fireEvent.scroll(document.querySelector('.ph')!);
    await pass(600000);
    expect(spoken()).toRead(/Saved/);
    fireEvent.click(turn()!);
    expect(page.getByRole('button', { name: 'Save' })).toBeSeen();
  });
  it('a tap on it holds it for good', async () => {
    const { saved } = await open();
    await saved();
    fireEvent.pointerDown(foot(), { pointerType: 'touch' });
    fireEvent.pointerMove(document.body);
    await pass(60000);
    expect(turn()).not.toBeNull();
  });
  it('not when the focus comes into the answer, which is how a screen reader arrives', async () => {
    const { saved } = await open();
    fireEvent.pointerMove(document.body);
    await saved();
    act(() => turn()!.focus());
    await pass(60000);
    expect(turn()).toHaveKeyboard();
  });
  it('not when the focus was in the answer already', async () => {
    const { saved } = await open();
    fireEvent.pointerMove(document.body);
    act(() => foot().focus());
    await saved();
    await pass(60000);
    expect(turn()).not.toBeNull();
  });
  it('a focus somewhere else on the page does not hold it', async () => {
    const { saved } = await open();
    fireEvent.pointerMove(document.body);
    await saved();
    act(() => document.querySelector<HTMLElement>('.bar button')!.focus());
    await pass(6100);
    expect(turn()).toBeNull();
  });
  it('while it stays, the old computer goes on with the entry of somebody else, and the phone does not mix them', async () => {
    const { saved, hear, store } = await open();
    await saved();
    const desk = () => [...document.querySelector('.desk')!.children].filter((el) => !el.matches('.phone-slot')).map((el) => el.outerHTML).join('');
    await hear(screen('main-menu'));
    const before = desk();
    await hear(job(OTHER, 'typing'), box(OTHER, 'name', 'started'), screen(screenNames.find((name) => name !== 'main-menu')!));
    // The desk goes on, and the phone still tells of the example alone. That the glass itself changes is a picture, which a test without a browser cannot see.
    expect(desk()).not.toBe(before);
    expect(store.get().page!.jobs.get(OTHER)!.state).toBe('typing');
    await pass(1500);
    expect(spoken()).toRead(/^Example\. .*Saved/);
    expect(document.querySelectorAll('.ph [data-phase="started"]')).toHaveLength(0);
  });
  it('it does not hide that its shop has ended', async () => {
    const { saved, store } = await open();
    await saved();
    act(() => store.set({ link: 'ended', mine: [] }));
    expect(turn()).toBeNull();
    expect(page.getByText('This copy of the shop has ended.')).toBeSeen();
  });
});
