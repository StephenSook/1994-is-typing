// What the two specs of /setup share. The programs are real ones of this repo. Their files are only read, never run.
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';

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
  // A true head of 32 bytes, then the code that makes the error.
  const crt = Buffer.alloc(512);
  crt.write('MZ');
  crt.writeUInt16LE(1, 4);
  crt.writeUInt16LE(2, 8);
  crt.write('\xf7\xd0\xf7\xd2\xb9\x37\x00\xf7\xf1', 64, 'latin1');
  writeFileSync(join(to, 'CRT.EXE'), crt);
  for (const name of ['BROKEN1.EXE', 'BROKEN2.EXE', 'BROKEN3.EXE', 'BROKEN4.EXE']) writeFileSync(join(to, name), 'MZ');
  // A part behind the program, an index that is cut, a whole one, a table of another kind, and the book of another program.
  appendFileSync(join(to, 'POS.EXE'), Buffer.alloc(600, 1));
  cpSync(join(repo, 'programs/sccv/book/CVICLI1.NTX'), join(to, 'WHOLE.NTX'));
  writeFileSync(join(to, 'CUT.NTX'), '');
  const other = readFileSync(join(to, 'IMPRESS.DBF'));
  other[0] = 0x30;
  writeFileSync(join(to, 'OTHER.DBF'), other);
  cpSync(join(repo, 'programs/sccv/files'), join(to, 'ANOTHER PROGRAM'), { recursive: true });
  cpSync(join(repo, 'programs/sccv/book'), join(to, 'ANOTHER PROGRAM'), { recursive: true });
  cpSync(join(to, 'BANCO.DBF'), join(to, 'ANOTHER PROGRAM/BANCO.DBF'));
  return to;
};
export const folder = (page: Page) => page.locator('input[type=file][webkitdirectory]');
export const file = (page: Page) => page.locator('input[type=file]:not([webkitdirectory])');
export const verdict = (page: Page) => page.locator('.verdict');
export const row = (page: Page, point: string) => page.locator(`.grid [data-point="${point}"]`);
/** Says which program the shop starts. The page asks only when there is more than one. */
export const pick = (page: Page, program: string) => page.locator('.which select').selectOption(program);
const GOOD = { screen: 'letters', key: 'no', pcs: 'one', own: 'bought', job: 'add', years: 'no' };
export async function answer(page: Page, change: Partial<typeof GOOD> = {}, letters = 'pt') {
  for (const [point, value] of Object.entries({ ...GOOD, ...change })) await page.locator(`[data-point="${point}"] input[value="${value}"]`).check();
  await page.locator('.questions select').selectOption(letters);
}
/** A saved screen that says every trouble a screen can say. */
const TROUBLES = 'HASP not found\r\nNot enough memory\r\nRuntime error 200 at 0D3A:0091.\r\n';
/** Everything on the sheet at once: each answer that is not a plain yes, and the findings of a folder beside those of a screen. */
export async function fillAll(page: Page) {
  await answer(page, { screen: 'unsure', key: 'unsure', pcs: 'unsure', own: 'unsure', job: 'change', years: 'yes' }, 'es');
  await folder(page).setInputFiles(worst());
  await pick(page, 'POS.EXE');
  for (const point of ['error200', 'serial', 'print', 'key'] as const) await row(page, point).waitFor();
  await file(page).setInputFiles({ name: 'ERROR.TXT', mimeType: 'text/plain', buffer: Buffer.from(TROUBLES) });
  for (const [point, n] of [['known', 1], ['error200', 2], ['memory', 2], ['system', 3], ['files', 5], ['key', 3], ['screen', 2]] as const) await expect(row(page, point).locator('p'), point).toHaveCount(n);
  await page.locator('.owner input').fill('Sample Software and Sons, Limited');
  await page.locator('.owner select').nth(0).selectOption('BA');
  await page.locator('.owner select').nth(2).selectOption('C');
}
