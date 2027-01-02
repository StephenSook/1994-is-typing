// What the two specs of /setup share. The programs are real ones of this repo. Their files are only read, never run.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  // One of our own programs, with a part behind its first one. One of its files is missing and one is another one.
  const to = shop('alankar', 'WORST');
  rmSync(join(to, 'CLIENT.TRP'));
  cpSync(join(repo, 'programs/sccv/book/CVBCLIEN.DBF'), join(to, 'COLORS.DBF'));
  cpSync(join(repo, 'programs/fluxo/book'), to, { recursive: true });
  writeFileSync(join(to, 'GO.BAT'), 'MODE COM1\r\nCOPY BILL.TXT LPT1\r\n');
  writeFileSync(join(to, 'HASPDOS.SYS'), 'x');
  // A true head of 32 bytes, then the code that makes the error.
  const crt = Buffer.alloc(512);
  crt.write('MZ');
  crt.writeUInt16LE(1, 4);
  crt.writeUInt16LE(2, 8);
  crt.write('\xf7\xd0\xf7\xd2\xb9\x37\x00\xf7\xf1', 64, 'latin1');
  writeFileSync(join(to, 'CRT.EXE'), crt);
  for (const name of ['BROKEN1.EXE', 'BROKEN2.EXE', 'BROKEN3.EXE', 'BROKEN4.EXE']) writeFileSync(join(to, name), '');
  // A memo file without its table, a table of another kind, and the book of another program.
  cpSync(join(repo, 'programs/sccv/book/CVREPAR.DBT'), join(to, 'LEFT.DBT'));
  const other = readFileSync(join(to, 'IMPRESS.DBF'));
  other[0] = 0x30;
  writeFileSync(join(to, 'OTHER.DBF'), other);
  cpSync(join(repo, 'programs/sccv/files'), join(to, 'ANOTHER PROGRAM'), { recursive: true });
  cpSync(join(repo, 'programs/sccv/book'), join(to, 'ANOTHER PROGRAM'), { recursive: true });
  cpSync(join(to, 'BANCO.DBF'), join(to, 'ANOTHER PROGRAM/BANCO.DBF'));
  return to;
};
/** Our fast reader broke down over this whole table once: it looked for the next number of a counter, and behind this one there is none.
    That fault is gone. So `brittle` lets the reader break down over it, in the same way. */
export const crash = () => {
  const rows = ['1', '18446744073709551615', '5'];
  const head = Buffer.alloc(66);
  head.set([3, 99, 1, 1, rows.length]);
  head.writeUInt16LE(66, 8);
  head.writeUInt16LE(21, 10);
  head.write('NUMBER\0\0\0\0\0C', 32, 'latin1');
  head[48] = 20;
  head[64] = 13;
  return Buffer.concat([head, Buffer.from(rows.map((row) => ` ${row.padEnd(20)}`).join('') + '\x1a', 'latin1')]);
};
/** From now on each new reader stops at the table `crash`, as a fault in it stops it, and is then of no use for anything. */
export function brittle(web: typeof WebAssembly) {
  const Real = web.Instance;
  type Call = (...all: number[]) => unknown;
  web.Instance = function (module: WebAssembly.Module, imports?: WebAssembly.Imports) {
    const real = new Real(module, imports);
    const { keep, ask, forget, memory } = real.exports as unknown as { keep?: Call; ask: Call; forget: Call; memory: WebAssembly.Memory };
    if (!keep) return real;
    let [holds, broken] = [false, false];
    const unlessBroken = (call: Call): Call => (...all) => { if (broken) throw new web.RuntimeError('unreachable'); return call(...all); };
    return { exports: {
      ...real.exports,
      keep: unlessBroken((...all) => {
        holds = new TextDecoder('latin1').decode(new Uint8Array(memory.buffer, all[4]!, all[5]!)).includes('18446744073709551615');
        return keep(...all);
      }),
      ask: unlessBroken((...all) => { broken = holds; return unlessBroken(ask)(...all); }),
      forget: unlessBroken(forget),
    } };
  } as unknown as typeof Real;
  // The loader of the checker asks whether it got one of these.
  web.Instance.prototype = Real.prototype;
}
export const folder = (page: Page) => page.locator('input[type=file][webkitdirectory]');
export const file = (page: Page) => page.locator('input[type=file]:not([webkitdirectory])');
export const verdict = (page: Page) => page.locator('.verdict');
/** A topic can stand in more than one part of the sheet: what we saw, what is still open, what the person answered. */
export const row = (page: Page, point: string, part?: 'looked' | 'open' | 'said') => page.locator(`.sheet [data-mark${part ? `="${part}"` : ''}] [data-point="${point}"]`);
/** Says which program the shop starts. The page asks only when there is more than one. */
export const pick = (page: Page, program: string) => page.locator('.which select').selectOption(program);
const GOOD = { screen: 'letters', key: 'no', pcs: 'one', own: 'bought', job: 'add', years: 'no' };
export async function answer(page: Page, change: Partial<typeof GOOD> = {}, letters = 'pt') {
  for (const [point, value] of Object.entries({ ...GOOD, ...change })) await page.locator(`[data-point="${point}"] input[value="${value}"]`).check();
  await page.locator('.questions select').selectOption(letters);
}
const TROUBLES = 'HASP not found\r\nNot enough memory\r\n';
/** Everything on the sheet at once: each answer that is not a plain yes, and the findings of a folder beside those of a screen. */
export async function fillAll(page: Page) {
  await folder(page).setInputFiles(worst());
  await pick(page, 'ALANKAR.EXE');
  // A change of the program clears every answer, so they come after it.
  await answer(page, { screen: 'unsure', key: 'unsure', pcs: 'unsure', own: 'unsure', years: 'yes' }, 'es');
  for (const point of ['error200', 'serial', 'print', 'key'] as const) await row(page, point, 'open').waitFor();
  await file(page).setInputFiles({ name: 'ERROR.TXT', mimeType: 'text/plain', buffer: Buffer.from(TROUBLES) });
  for (const [point, n] of [['known', 2], ['error200', 1], ['memory', 2], ['system', 3], ['files', 6], ['key', 3], ['screen', 2]] as const) await expect(row(page, point).locator('p'), point).toHaveCount(n);
  await page.locator('.owner input').fill('Sample Software and Sons, Limited');
  await page.locator('.owner select').nth(0).selectOption('BA');
  await page.locator('.owner select').nth(2).selectOption('C');
}
/** The same sheet with two things that stop the program. Then the facts of the owner are gone from it. */
export async function stopAll(page: Page) {
  await file(page).setInputFiles({ name: 'ERROR.TXT', mimeType: 'text/plain', buffer: Buffer.from(`${TROUBLES}Runtime error 200 at 0D3A:0091.\r\n`) });
  for (const [point, value] of [['job', 'change'], ['key', 'yes']]) await page.locator(`.questions [data-point="${point}"] input[value="${value}"]`).check();
  await expect(page.locator('[data-mark="stops"] li')).toHaveCount(2);
}
