// The page with a made-up doctor, so a test decides what was found and when the answer comes.
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Finding } from '../../src/extras/fit/verdict';
import { Page } from '../../src/setup/Page';
import { say } from '../../src/setup/words';
import { en } from '../../src/setup/words/en';

let waiting: ((found: Finding[]) => Promise<void>)[] = [];
beforeEach(() => {
  waiting = [];
  vi.stubGlobal('Worker', class {
    onmessage?: (e: { data: object }) => void;
    terminate() { this.onmessage = undefined; }
    postMessage() { waiting.push((found) => act(async () => { this.onmessage?.({ data: { found } }); await Promise.resolve(); })); }
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const whole: Finding[] = [{ point: 'files', when: 'dbase', values: { n: 2 } }, { point: 'system', when: 'dos', values: { what: 'A.EXE' } }, { point: 'memory', when: 'fits', values: { what: 'A.EXE', n: 1, of: 2 } }];
const inputs = () => [...document.querySelectorAll<HTMLInputElement>('input[type=file]')] as [HTMLInputElement, HTMLInputElement];
const give = async (input: HTMLInputElement, name: string, found?: Finding[]) => {
  // jsdom keeps the accept list of a picker, and so does a person's browser.
  await userEvent.upload(input, new File(['x'], name, { type: 'text/plain' }));
  await vi.waitFor(() => { expect(waiting.length).toBeGreaterThan(0); });
  const answer = waiting.pop()!;
  if (found) await answer(found);
  return answer;
};
const verdict = () => document.querySelector('.verdict')!.textContent;
const rows = (point: string) => [...document.querySelectorAll(`.grid [data-point="${point}"] p`)].map((p) => p.textContent);
const choose = async (point: string, value: string) => { await userEvent.click(document.querySelector(`[data-point="${point}"] input[value="${value}"]`)!); };
const answer = async () => {
  for (const [point, value] of Object.entries({ screen: 'letters', key: 'no', pcs: 'one', own: 'bought', job: 'add', years: 'no' })) await choose(point, value);
  await userEvent.selectOptions(document.querySelector('.questions select')!, 'pt');
};
const owner = async () => {
  await userEvent.type(screen.getByLabelText('Maker of the program'), 'Sample Software');
  await userEvent.selectOptions(screen.getByLabelText('Country of the shop'), 'BR');
  await userEvent.selectOptions(screen.getByLabelText('Drive letter it lived on'), 'C');
};
const step = () => document.querySelector('.step')!.textContent;
const show = () => render(<Page words={say('en', en)} />);

it('another folder takes everything of the first shop with it', async () => {
  show();
  await give(inputs()[0], 'SHOP1', whole);
  await give(inputs()[1], 'MENU.TXT', [{ point: 'screen', when: 'letters' }, { point: 'key', when: 'seen', values: { what: 'HASP' } }]);
  await answer();
  await owner();
  expect(rows('key').join()).toContain('HASP');
  await give(inputs()[0], 'SHOP2', whole);
  expect(verdict()).toBe('Questions left: 7');
  expect(rows('key')).toEqual([]);
  expect(screen.queryByText('MENU.TXT')).toBeNull();
  expect(screen.getByLabelText<HTMLInputElement>('Maker of the program').value).toBe('');
  expect(screen.getByLabelText<HTMLSelectElement>('Country of the shop').value).toBe('');
});
it('also when the first folder was taken out before the second came, but the first folder itself takes nothing', async () => {
  show();
  await answer();
  await give(inputs()[0], 'SHOP1', whole);
  expect(verdict()).toBe('Should work');
  await userEvent.click(screen.getByRole('button', { name: 'Take out the folder' }));
  expect(verdict()).toBe('We cannot say yet');
  await give(inputs()[0], 'SHOP2', whole);
  expect(verdict()).toBe('Questions left: 7');
});
it('one button empties the page, and is not there when the page is empty', async () => {
  show();
  expect(screen.queryByRole('button', { name: 'Start again' })).toBeNull();
  await answer();
  await owner();
  await give(inputs()[0], 'SHOP1', whole);
  await userEvent.click(screen.getByRole('button', { name: 'Start again' }));
  expect(verdict()).toBe('Questions left: 7');
  expect(document.querySelector('.said')!.textContent).toBe('');
  expect(document.querySelectorAll(':checked:not(option)')).toHaveLength(0);
  expect(screen.queryByRole('button', { name: 'Start again' })).toBeNull();
  expect(document.activeElement?.tagName).toBe('H1');
});
it('a finding goes when its source goes, and never stays behind with an old file name', async () => {
  const fault = vi.spyOn(console, 'error');
  show();
  await give(inputs()[0], 'SHOP1', [...whole, { point: 'key', when: 'seen', values: { what: 'HASPDOS.SYS' } }]);
  await give(inputs()[1], 'ERROR.TXT', [{ point: 'screen', when: 'letters' }, { point: 'key', when: 'seen', values: { what: 'HASP' } }]);
  expect(rows('key')).toHaveLength(2);
  await choose('key', 'yes');
  await choose('key', 'no');
  await userEvent.click(screen.getByRole('button', { name: 'Take out the folder' }));
  expect(rows('key').join()).not.toContain('HASPDOS.SYS');
  expect(rows('key').join()).toContain('HASP');
  await userEvent.click(screen.getByRole('button', { name: 'Take out the screen' }));
  expect(rows('key').join()).not.toContain('HASP');
  expect(fault.mock.calls.flat().join()).not.toMatch(/same key/);
});
it('gives no answer and is not ready while a file is being read', async () => {
  show();
  await answer();
  await owner();
  await give(inputs()[0], 'SHOP1', whole);
  expect(step()).toContain('Everything is here.');
  const later = await give(inputs()[1], 'MENU.TXT');
  expect(verdict()).toBe('Reading...');
  expect(step()).toBe('Reading...');
  await later([{ point: 'screen', when: 'letters' }]);
  expect(verdict()).toBe('Should work');
  expect(step()).toContain('Everything is here.');
});
it('a folder without a program never makes the page ready', async () => {
  show();
  await answer();
  await owner();
  await give(inputs()[0], 'SHOP1', [{ point: 'files', when: 'other' }, { point: 'system', when: 'none' }]);
  expect(verdict()).toBe('We cannot say yet');
  expect(document.querySelector('.person')!.textContent).toMatch(/^Still missing: .*Program.*Files|^Still missing: .*Files.*Program/);
  expect(step()).toBe('We cannot say yet');
});
it('says so when the worker does not start, and the button is still there', async () => {
  vi.stubGlobal('Worker', function Worker() { throw new Error('not allowed'); });
  show();
  await userEvent.upload(inputs()[0], new File(['x'], 'SHOP1'));
  expect(await screen.findByText(/^Our reader did not start\. Load this page again/)).toBeTruthy();
  expect(screen.queryByText('Reading...')).toBeNull();
});
it('offers UTC, also after another zone was chosen', async () => {
  show();
  const zone = screen.getByLabelText<HTMLSelectElement>('Time zone of the shop');
  await userEvent.selectOptions(zone, 'America/Sao_Paulo');
  await userEvent.selectOptions(zone, 'UTC');
  expect(zone.value).toBe('UTC');
});
it('the sheet names the language and the licence that were chosen', async () => {
  show();
  await answer();
  const facts = within(document.querySelector('.sheet dl')!);
  expect(facts.getByText('Portuguese')).toBeTruthy();
  expect(facts.getByText('Bought, or made for us')).toBeTruthy();
  await choose('own', 'rent');
  expect(facts.getByText('We rent it')).toBeTruthy();
});
