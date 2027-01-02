// What the room shows, from the one store and nothing else: no receipt, no paper. No machine, no light.
import type { ReceiptView } from '@1994/contract';
import { savedBy, settled, type Now } from '../app/now';
import type { ProgramNamed } from '../app/programs';
import { typedBytes } from '../look/crt/state';
import type { Disk, RoomState } from '../look/room';
import { fourChecks } from '../phone/view/checks';
import type { Said } from '../words/use';
import { letterOf } from './oldText';
import type { MachineState } from './types';

/** The spike holds this many. A longer line does not make it higher. */
const SPIKE = 8;

/** Only receipts that stand behind a Saved of the place that this page shows now. */
const receipts = (now: Now): ReceiptView[] => [...(now.page?.jobs.values() ?? [])].flatMap((job) => savedBy(now, job) ?? []);

const IN_LINE = new Set(['waiting', 'typing', 'checking']);
/** One slip for each entry in the line. It leaves when its entry is done, and an entry that is only on this phone has none. */
export const papersOf = ({ page }: Now) => Math.min(SPIKE, [...(page?.jobs.values() ?? [])].filter((job) => IN_LINE.has(job.state)).length);

export const powerOf = (machine: MachineState): Pick<RoomState, 'power' | 'cut'> => ({
  power: machine === 'checking' ? 'on' : machine === 'on' || machine === 'starting' ? machine : 'stopped',
  // No computer at all is not a power cut: the lamp stays on, and the glass says why it is dark.
  cut: machine === 'off',
});

/** The newest receipt that came while the page was open. One that was there before is not printed again. */
export const newReceipt = (now: Now, before: ReadonlySet<string>): ReceiptView | undefined =>
  receipts(now).filter((r) => !before.has(r.jobId)).sort((a, b) => b.rev - a.rev)[0];
export const receiptIds = (now: Now): ReadonlySet<string> => new Set(receipts(now).map((r) => r.jobId));
/** What was over before this page looked. Its receipt comes with a later answer, and it is not printed again. */
export const doneIds = ({ page }: Now): ReadonlySet<string> => new Set([...(page?.jobs.values() ?? [])].filter((job) => settled(job)).map((job) => job.id));

/** So many letters of a line can be seen. The paper is wider, but a window of 1280 or 1440 cuts it off at its right side. */
const LINE = 15;
/** Lines of whole words. A word that is longer than a line goes on in the next one, because no letter may be lost. */
const fit = (words: string) => words.replace(/[\u2066-\u2069]/g, '').split(' ').flatMap((word) => {
  const letters = [...word];
  return letters.length > LINE ? Array.from({ length: Math.ceil(letters.length / LINE) }, (_, n) => letters.slice(n * LINE, (n + 1) * LINE).join('')) : [word];
}).reduce<string[]>((lines, word) => {
  const last = lines.at(-1);
  if (last && [...last].length + 1 + [...word].length <= LINE) lines[lines.length - 1] = `${last} ${word}`;
  else lines.push(word);
  return lines;
}, []);
/** The printer pushes the paper on when it is done. The last line would stay down in the slot, where nobody sees it. */
const FEED = ['', ''];

/** The receipt as the printer writes it. Every number in it comes from the check. */
export function printed(receipt: ReceiptView | undefined, program: ProgramNamed, t: Said['t']): string[] {
  if (!receipt) return [];
  const { file, rowsBefore, rowsAfter, fields } = receipt;
  const rows = rowsBefore === undefined || rowsAfter === undefined ? [] : fit(`${t('rows')} ${rowsBefore} > ${rowsAfter}`);
  const checks = fields.length ? fourChecks(receipt, t).filter((c) => c.ok).flatMap((c) => fit(c.words)) : [];
  // The old program can print a bill of its own. This is not that one, and the paper says so.
  const only = [...t('ownCheck').split(/(?<=[.\u0964]) /), ...(receipt.place === 'practice' ? [t('practiceReceipt')] : [])].flatMap(fit);
  return [...fit(`${t('receipt')} ${receipt.rev}`), ...only, '', ...fit(program.name), ...(file ? fit(file) : []), ...rows, '', ...checks, ...FEED];
}

/** The program in use is a disk in the rack, when its country and its year are proven. */
export function disksOf({ id, country, year, yearProof }: ProgramNamed): Disk[] {
  const name = country && new Intl.DisplayNames(['en'], { type: 'region' }).of(country);
  return name && year && yearProof ? [{ id, country: name, year: String(year) }] : [];
}

/** The letters that the old program took since the last picture. */
export function lettersTyped(before: Now, now: Now): string[] {
  const [a, b] = [before.page?.screen, now.page?.screen];
  return a && b && a !== b ? typedBytes(a, b).map((byte) => letterOf(b.table, byte)) : [];
}
