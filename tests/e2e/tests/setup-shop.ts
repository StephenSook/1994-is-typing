// What the two specs of /setup share. The programs are real ones of this repo. Their files are only read, never run.
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

export const repo = join(import.meta.dirname, '../../..');
export const temp = mkdtempSync(join(tmpdir(), 'setup-'));
/** The folder as a shop has it: the program and its files together. */
export const shop = (id: string, name = id.toUpperCase()) => {
  const to = join(temp, name);
  mkdirSync(to, { recursive: true });
  for (const part of ['files', 'book']) cpSync(join(repo, 'programs', id, part), to, { recursive: true });
  return to;
};
/** A folder with every trouble that the doctor knows, so its sheet is as long as a sheet can be. */
export const worst = () => {
  const to = shop('dhpos', 'WORST');
  cpSync(join(repo, 'programs/fluxo/book'), to, { recursive: true });
  writeFileSync(join(to, 'GO.BAT'), 'SET KEY=HASP\r\nCOPY BILL.TXT LPT1\r\n');
  writeFileSync(join(to, 'HASPDOS.SYS'), 'x');
  writeFileSync(join(to, 'CRT.EXE'), Buffer.from('MZ' + '\0'.repeat(40) + '\xf7\xd0\xf7\xd2\xb9\x37\x00\xf7\xf1', 'latin1'));
  return to;
};
export const folder = (page: Page) => page.locator('input[type=file][webkitdirectory]');
export const file = (page: Page) => page.locator('input[type=file]:not([webkitdirectory])');
export const verdict = (page: Page) => page.locator('.verdict');
export const row = (page: Page, point: string) => page.locator(`.grid [data-point="${point}"]`);
const GOOD = { screen: 'letters', key: 'no', pcs: 'one', own: 'bought', job: 'add', years: 'no' };
export async function answer(page: Page, change: Partial<typeof GOOD> = {}, letters = 'pt') {
  for (const [point, value] of Object.entries({ ...GOOD, ...change })) await page.locator(`[data-point="${point}"] input[value="${value}"]`).check();
  await page.locator('.questions select').selectOption(letters);
}
/** Everything on the sheet at once. */
export async function fillAll(page: Page) {
  await answer(page, { screen: 'unsure', key: 'unsure', pcs: 'unsure', own: 'unsure', job: 'change', years: 'yes' }, 'he');
  await folder(page).setInputFiles(worst());
  for (const point of ['error200', 'serial', 'print', 'key'] as const) await row(page, point).last().waitFor();
  await page.locator('.owner input').fill('Sample Software and Sons, Limited');
  await page.locator('.owner select').nth(0).selectOption('BA');
  await page.locator('.owner select').nth(2).selectOption('C');
}
