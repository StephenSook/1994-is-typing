// What both sides work with: the real old program, its starting book, and the one judge that decides both. Nothing of the person's own practice book is opened here.
import { openAgain, readBook, shared, strangeFiles } from '../../../../../bench/twin/judge';
import { bookSha, loadChecker, type Checker } from '../../local/checker';
import checkerWasm from '../../local/checker/web_bg.wasm.pack?url';
import { computers, type Computers } from '../../local/computer';
import engine from '../../local/js-dos/pkg/wdosbox.js?url';
import engineWasm from '../../local/js-dos/pkg/wdosbox.wasm.pack?url';
import { openKeep } from '../../local/keep';
import { split, unpacked } from '../../local/load';
import type { Files } from '../../local/pc.worker';
import { PracticeError, runPractice, type Options, type Practice } from '../../local/practice';
import { approve, BOXES, plain, readColumn } from '../../local/sccv';
import pack from '../../local/sccv/sccv.pack?url';
import type { Card } from './cards';
import type { Judged } from './run';
import type { Wish } from './steps';

export interface Shop { checker: Checker; program: Files; book: Files; make(): Computers }

let once: Promise<Shop> | undefined;
/** Fetched once, after a tap. */
export const openShop = () => once ??= (async () => {
  const [wasm, checker, files] = await Promise.all([
    unpacked(engineWasm), unpacked(checkerWasm).then((b) => WebAssembly.compile(b)).then(loadChecker), unpacked(pack).then(split),
  ]);
  return { checker, ...files, make: () => computers({ engine: new URL(engine, document.baseURI).href, wasm }) };
})().catch((error: unknown) => { once = undefined; throw error; });

/** The next free number, and every box as the program takes it. */
export function wishFor({ checker, book }: Pick<Shop, 'checker' | 'book'>, card: Card): Wish {
  const { values, problem } = approve(card);
  if (!values) throw new Error(`the card does not fit: ${problem.key}`);
  const taken = checker.rows(book).map((r) => String(Number(r.key)));
  return { number: String(Math.max(0, ...taken.map(Number)) + 1), taken, values };
}

/** Another name than the practice book has, and always empty at the start. */
const KEEP = '1994:versus';
async function empty() { const keep = await openKeep(KEEP); try { await keep.clear(); } finally { keep.close(); } }
/** The practice copy as it ships, over a book of its own. One tab at a time, as there. */
export async function openOwnPractice(shop: Shop, options: Options): Promise<Practice> {
  let letGo = () => {};
  await new Promise<void>((has, hasNot) => {
    navigator.locks.request(KEEP, { ifAvailable: true }, (lock) => {
      if (!lock) { hasNot(new PracticeError('open_elsewhere')); return undefined; }
      has();
      return new Promise<void>((done) => { letGo = done; });
    }).catch(hasNot);
  });
  try {
    await empty();
    const practice = await runPractice({ keep: await openKeep(KEEP), checker: shop.checker, computers: shop.make(), program: shop.program, book: shop.book }, options);
    return { ...practice, close() { practice.close(); void empty().catch(() => undefined).finally(letGo); } };
  } catch (error) { letGo(); throw error; }
}

const day = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const same = (a: Uint8Array, b: Uint8Array | undefined) => a.length === b?.length && a.every((x, i) => x === b[i]);

/** Reads what one side left in the files. It is not told which side that was. A run over midnight has two days, and the record may have either. */
export async function judge(shop: Shop, files: Files | undefined, wish: Wish, typed = new Date(), ended = typed): Promise<Judged> {
  const nothing = { right: false, there: false, differs: [] };
  if (!files) return { ...nothing, check: 'refused: the files could not be read' };
  const { checker, program, book } = shop;
  const found = new Map(files);
  const broken = program.find(([name, bytes]) => !same(bytes, found.get(name)))?.[0];
  const after = files.filter(([name]) => !program.some(([own]) => own === name)).sort(([a], [b]) => (a < b ? -1 : 1));
  const all = shop.make();
  try {
    const old = checker.rows(book);
    const rows = checker.rows(after);
    const added = rows.filter((r) => !old.some((o) => o.key === r.key));
    const there = added.length > 0;
    const today = [typed, ended].map(day).find((d) => d === added[0]?.values.DATCLI) ?? day(typed);
    const differs = added.length === 1 ? BOXES.flatMap((b) => {
      const [asked, has] = [wish.values[b.key]!, readColumn(b, added[0]!.values[b.column]!)];
      const empty = (s: string) => (b.pattern ? plain(s) && s : s);
      return empty(asked) === empty(has) ? [] : [{ key: b.key, asked, found: empty(has) }];
    }) : [];
    const sha = await bookSha(after);
    if (broken) return { right: false, there, differs, book: sha, check: `refused: ${broken} changed` };
    const wrong = [...readBook(old, rows, [wish.values], today).wrong, ...strangeFiles(book, after)];
    let opened;
    if (added.length === 1) {
      const pc = all.make({ frame: () => undefined, tell: () => undefined });
      await pc.start([...program, ...after], typed);
      opened = await openAgain(checker, pc, added[0]!.key, wish.values);
    }
    const check = await shared(checker, book, after, wish.values, opened, day(typed), day(ended));
    const right = check === 'accepted' && !!opened?.same && !wrong.length;
    return { right, there, differs, book: sha, check: right || check !== 'accepted' ? check : `refused: ${opened?.why ?? wrong[0] ?? 'it opens with other words'}` };
  } catch (error) {
    return { ...nothing, check: `refused: ${error instanceof Error ? error.message : String(error)}` };
  } finally { all.end(); }
}
