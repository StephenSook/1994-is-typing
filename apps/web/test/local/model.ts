// One entry, and things that go wrong at chosen moments: somebody types at the old computer, the plug is pulled, the page is loaded again,
// another tab goes on, a screen or a disk cannot be read. After that a person taps. The same few rules are asked after every step.
// The book, the checker and the browser's database code are the real ones. The old program is a stand-in.
import type { LiveEvent } from '@1994/contract';
import type { Checker } from '../../src/local/checker';
import type { Computer, Computers, Seen } from '../../src/local/computer';
import { Stop, type Plan } from '../../src/local/driver';
import { openKeep, type Keep } from '../../src/local/keep';
import type { Files } from '../../src/local/pc.worker';
import { runPractice, type Practice } from '../../src/local/practice';
import { BOXES, readColumn } from '../../src/local/sccv';
import { initial, receive, type Page } from '../../src/phone/store';
import { book, customers, DAY, edited, program, typed } from './book';

/** What can happen. lost = the disk cannot be read any more. corrupt = the disk comes out with a wrong letter that the screen does not show. */
export const ACTS = ['phone5', 'phone6', 'add', 'parts', 'ours', 'cut', 'reload', 'tab', 'corrupt', 'noScreen', 'wrongCode', 'stop', 'lost', 'again'] as const;
export type Act = (typeof ACTS)[number];
/** When. The second word of `open` and `files` is the computer: 1 typed the entry. */
export const MOMENTS = ['idle', 'first', 'typing', 'typed', 'open 1', 'opened 1', 'files 1', 'read 1', 'open 2', 'opened 2', 'files 2', 'read 2', 'before keep', 'after keep'] as const;
export type Moment = (typeof MOMENTS)[number];
export interface Happens { at: Moment; does: Act; nth?: number }
export type Tap = 'found' | 'last' | 'again' | 'reload' | 'other';

const ONE = '11111111-1111-4111-8111-111111111111';
const TWO = '22222222-2222-4222-8222-222222222222';
const ANA = { name: 'Sample, Ana', postcode: '13010000', state: 'SP', group: 'N' };
const BEA = { ...ANA, name: 'Sample, Bea' };
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
const bytes = (files: Files) => JSON.stringify(files.map(([name, b]) => [name, Buffer.from(b).toString('latin1')]));
const parts = (files: Files): Files => files.map(([name, b]) => [name, name === 'CVBPECAS.DBF' ? Uint8Array.from([...b, 7]) : b]);

interface Change { what: Act; there(files: Files): boolean; pc: Box; given?: 'choice' | 'unseen' }
interface Box { files: Files; off: boolean; begun: boolean; corrupt: boolean; lost: boolean; odd?: boolean; failed?: boolean }

let n = 0;
/** Gives back what was broken, in words, and nothing when every rule held. */
export async function play(checker: Checker, happens: Happens[], taps: Tap[] = ['again', 'other', 'again', 'reload', 'again']): Promise<string[]> {
  const broken = new Set<string>();
  const name = `model ${n++}`;
  const db = await openKeep(name); // reads what the browser really holds
  const left = happens.map((h) => ({ ...h, nth: h.nth ?? 1 }));
  const changes: Change[] = [];
  const passed = new Set<string>(); // the books that the checker let through
  const asked = { [ONE]: 0, [TWO]: 0 } as Record<string, number>; // how often a person sent it
  const keys = { [ONE]: 0, [TWO]: 0 } as Record<string, number>; // how often it was really typed
  const needsTap = new Map<string, number>(); // the computer was lost in the middle: asked that often by then
  const most = { [ONE]: 1, [TWO]: 1 } as Record<string, number>; // the desk can type the same person too, and the person here took that book
  let writing = 0; // a write of this page that is on its way
  let pages = 0;
  let loaded: () => void = () => undefined; // tells that the page was loaded again
  let twin = false; // the desk typed the same person as we do
  let cuts = 0;
  let tabs = 0; // how often another tab wrote first. What was typed on its older book cannot be kept, so it is typed once more.
  let adopted = false;
  let corrupted = false;
  let live: Box | undefined;
  let current = ONE;
  let tab: { practice?: Practice; page?: Page; keep: Keep } | undefined;
  let quiet = false; // the other tab and the person's taps meet nothing new

  const has = (files: Files, find: (r: ReturnType<Checker['rows']>[number]) => boolean) => { try { return checker.rows(files.filter(([f]) => book.some(([b]) => b === f))).some(find); } catch { return false; } };
  const readable = (r: string) => r.trim();
  function desk(what: Act, pc: Box, code: string) {
    const change = (next: Files, there: Change['there']) => { pc.files = next; changes.push({ what, there, pc, ...(pc.lost && { given: 'unseen' }) }); };
    if (what === 'phone5' || what === 'phone6') {
      const [key, phone] = what === 'phone5' ? ['5', '(0019)555-0195'] : ['6', '(0019)555-0196'];
      change(edited(pc.files, key, { TELCLI: phone }), (f) => has(f, (r) => r.key === key && readable(r.values.TELCLI!) === phone));
    } else if (what === 'add') {
      const next = String(Math.max(0, ...checker.rows(pc.files.filter(([f]) => book.some(([b]) => b === f))).map((r) => Number(r.key))) + 1);
      change(typed(pc.files, next, { NOMCLI: 'SAMPLE, DESK', CEPCLI: '13010001', UFCLI: 'SP', CONSOR: 'N' }), (f) => has(f, (r) => readable(r.values.NOMCLI!) === 'SAMPLE, DESK'));
    } else if (what === 'parts') change(parts(pc.files), (f) => f.some(([file, b]) => file === 'CVBPECAS.DBF' && b.at(-1) === 7));
    else { twin = true; pc.files = typed(pc.files, code, { NOMCLI: 'SAMPLE, ANA', CEPCLI: '13010000', UFCLI: 'SP', CONSOR: 'N' }); }
  }
  /** The computer goes away and nobody could read its disk. What only it knew is gone, and nobody can see that. */
  function unseen(pc: Box | undefined, unwritten = false) {
    // Its disk was read, but the page goes before it is written down. That is the same as not read.
    if (!pc || (pc.off && !unwritten)) return;
    for (const c of changes) if (c.pc === pc && !c.given) c.given = 'unseen';
    if (pc.begun) needsTap.set(current, asked[current]!);
  }
  async function moment(at: Moment, pc?: Box, code = '23') {
    if (quiet) return;
    for (const h of left.filter((x) => x.at === at)) {
      if (--h.nth > 0) continue;
      left.splice(left.indexOf(h), 1);
      const box = pc ?? live;
      if (h.does === 'cut') { cuts++; void tab?.practice?.cut(); await wait(0); }
      else if (h.does === 'reload') { unseen(live, at === 'before keep'); await reload(); if (at !== 'idle') await new Promise(() => undefined); } // the page that was there does nothing more
      else if (h.does === 'tab') { tabs++; await elsewhere(); }
      else if (h.does === 'again') { asked[ONE]!++; void tab?.practice?.save(ANA, ONE); }
      else if (h.does === 'stop' && !at.includes('keep')) throw new Stop('stopped', 'the screen was not what it must be');
      else if (box && !box.off) {
        if (h.does === 'corrupt') { box.corrupt = true; corrupted = true; }
        else if (h.does === 'noScreen') { if (at.includes('keep')) continue; throw new Error('the screen cannot be read'); }
        else if (h.does === 'wrongCode') return 'wrongCode';
        else if (h.does === 'lost') { unseen(box); box.lost = true; }
        else desk(h.does, box, code);
      }
    }
    return undefined;
  }
  function computers(): Computers {
    let fail: (e: Error) => void = () => undefined;
    let mine: Box | undefined;
    const end = () => { if (mine) mine.off = true; fail(new Stop('stopped', 'off')); };
    const until = <T>(work: () => Promise<T>) => new Promise<T>((done, no) => { fail = no; work().then(done, no); });
    const out = (pc: Box): Files => {
      if (pc.lost) throw new Error('the disk cannot be read');
      return pc.corrupt ? pc.files.map(([f, b]) => { if (b !== customers(pc.files)) return [f, b]; const now = b.slice(); now[(b[8]! | (b[9]! << 8)) + 1 + 5 + 0] = 90; return [f, now]; }) : pc.files;
    };
    return {
      make(seen: Seen) {
        const pc: Box = { files: [], off: false, begun: false, corrupt: false, lost: false };
        let given = '';
        const alive = () => { if (pc.off) throw new Stop('stopped', 'the old computer was switched off'); };
        const which = () => (pc.begun ? 1 : 2);
        return {
          start: async (files) => { if (mine && !mine.off) { mine.off = true; } pc.files = files; given = bytes(files); mine = live = pc; },
          type: (plan: Plan) => until(async () => {
            alive();
            await moment('first', pc, checker.decode(plan.code));
            alive();
            if (bytes(pc.files) !== given) throw new Stop('touched', 'somebody worked here');
            pc.begun = true;
            const id = checker.decode(plan.boxes[0]!.want).trim().endsWith('ANA') ? ONE : TWO;
            current = id;
            keys[id]!++;
            await moment('typing', pc, checker.decode(plan.code));
            alive();
            const own = () => pc.files.filter(([f]) => book.some(([b]) => b === f));
            if (checker.rows(own()).some((r) => r.key === checker.decode(plan.code))) throw new Stop('stopped', 'the customer number is taken');
            const values = Object.fromEntries(BOXES.map((box, i) => [box.column, checker.decode(plan.boxes[i]!.want)]));
            values.NASCLI = '';
            values.CEPCLI = values.CEPCLI!.replace(/\D/g, '');
            pc.files = typed(pc.files, checker.decode(plan.code), values);
            seen.tell({ step: 'checking' });
            await moment('typed', pc, checker.decode(plan.code));
            alive();
          }),
          open: (plan: Plan) => until(async () => {
            alive();
            const odd = (await moment(`open ${which()}`, pc)) === 'wrongCode';
            if (odd) pc.odd = true;
            alive();
            const row = checker.rows(pc.files.filter(([f]) => book.some(([b]) => b === f))).find((r) => r.key === checker.decode(plan.code));
            const shown = row && { code: odd ? checker.encode('6') : checker.encode(row.key), boxes: BOXES.map((box) => checker.encode(readColumn(box, row.values[box.column]!))) };
            await moment(`opened ${which()}`, pc);
            alive();
            return shown;
          }),
          files: () => until(async () => { alive(); await moment(`files ${which()}`, pc); alive(); const now = out(pc); await moment(`read ${which()}`, pc); return now; }),
          // Reads the disk and switches off in one step, so nothing can be typed between the two.
          last: () => until(async () => { alive(); await moment(`files ${which()}`, pc).catch((error: unknown) => { pc.failed = true; throw error; }); alive(); const now = out(pc); pc.off = true; return now; }),
          days: async () => { alive(); return DAY; },
          rest: async () => undefined,
          end: () => { if (pc.failed) unseen(pc); pc.off = true; }, // the last look failed, and there is no other
        } satisfies Computer;
      },
      end,
      async cut() { let disk: Files | undefined; try { disk = mine && !mine.off ? out(mine) : undefined; } catch { /* nobody can read it */ } end(); return disk; },
    };
  }
  async function begin(meets = true) {
    const keep = await openKeep(name);
    const own: NonNullable<typeof tab> = { keep };
    const slow: Keep = Object.fromEntries(Object.entries(keep).map(([k, f]) => [k, async (...a: unknown[]) => {
      const writes = meets && !['shop', 'load', 'here', 'close', 'put'].includes(k);
      if (k === 'close') return (f as () => void)();
      const mine = pages;
      if (meets) writing++;
      try {
        if (writes) await moment('before keep');
        const r = await (f as (...b: unknown[]) => Promise<unknown>)(...a);
        if (k === 'save' && live?.odd) broken.add('a book was kept although the screen showed another customer');
        if (writes) await moment('after keep');
        return r;
      } finally { if (meets && mine === pages) writing--; }
    }])) as unknown as Keep;
    const watched: Checker = { ...checker, check: (...q) => { const v = checker.check(...q); passed.add(v.sha); return v; } };
    if (meets) tab = own;
    own.practice = await runPractice({ keep: slow, checker: watched, computers: computers(), program, book }, {
      pace: 0, dark: 0, onEvent(e: LiveEvent) { own.page = receive(own.page ?? initial(e.shopId), e, 0); },
    });
    return own;
  }
  async function reload() {
    const old = tab;
    pages++;
    writing = 0;
    old?.practice?.close();
    old?.keep.close();
    await begin();
    loaded();
  }
  /** Another tab, in a browser that cannot lock. It saves an entry of its own. */
  async function elsewhere() {
    const [was, wasLive, wasCurrent] = [quiet, live, current];
    quiet = true;
    const other = await begin(false);
    asked[TWO]!++;
    await other.practice!.save(BEA, TWO).catch(() => undefined);
    await still(other);
    other.practice!.close();
    [quiet, live, current] = [was, wasLive, wasCurrent];
  }
  const question = (t = tab) => t?.practice?.question();
  async function still(t?: typeof tab) {
    let calm = 0;
    const end = performance.now() + 10000;
    for (let i = 0; performance.now() < end && calm < 4; i++) {
      await wait(i < 20 ? 0 : 4);
      const at = t ?? tab; // a reload changes it meanwhile
      const on = at?.page?.power === 'on' && at.practice;
      const active = [...(at?.page?.jobs.values() ?? [])].some((j) => ['waiting', 'typing', 'checking'].includes(j.state));
      calm = on && (t || !writing) && (!active || question(at)?.id) ? calm + 1 : 0;
    }
    return calm >= 4;
  }
  const sound = async (when: string) => {
    await db.shop({ shopId: '', deviceId: '' }); // the book that the page opened
    const kept = await db.load();
    const files = kept.head?.files ?? book;
    const candidates = kept.questions.flatMap((q) => (q.files ? [q.files] : []));
    const rows = checker.rows(files);
    const say = (text: string) => { broken.add(`${text} (${when})`); };
    for (const [id, who] of [[ONE, 'SAMPLE, ANA'], [TWO, 'SAMPLE, BEA']] as const) {
      const often = rows.filter((r) => readable(r.values.NOMCLI!) === who).length;
      if (often > most[id]!) say(`${who} is in the book ${often} times`);
      const entry = kept.line.find((e) => e.view.id === id);
      if (entry?.view.state !== 'saved') continue;
      if (often < 1 || often > most[id]!) say(`${who} is called saved and is in the book ${often} times`);
      if (needsTap.get(id) === asked[id]) say(`${who} was typed again without a tap after a computer was lost in the middle`);
      if (!passed.size) say(`${who} is saved without a check`);
    }
    if (corrupted && !adopted && rows.some((r) => r.key === '1' && r.values.NOMCLI !== checker.rows(book)[0]!.values.NOMCLI)) say('a broken letter is in the book');
    for (const c of changes) {
      if (c.given) continue;
      if (c.there(files) || candidates.some(c.there) || (!c.pc.off && c.there(c.pc.files))) continue;
      const pending = kept.line.some((e) => ['conflict', 'unsure'].includes(e.view.state)) && !kept.line.some((e) => e.view.state === 'saved' && e.job.kind === 'add');
      if (!pending) say(`the work of the desk is gone: ${c.what}`);
    }
    for (const id of [ONE, TWO]) if (keys[id]! > 2 * Math.max(1, asked[id]!) + cuts + tabs) say(`typed ${keys[id]} times after ${asked[id]} taps`);
  };
  async function step(when: string, work: () => Promise<unknown>) {
    // A page that was loaded again never answers what the one before it was asked.
    await Promise.race([work(), new Promise<void>((done) => { loaded = done; })]);
    if (!(await still())) throw new Error(`the line stands still and asks nobody (${when}): ${tab?.practice ? JSON.stringify([...(tab.page?.jobs.values() ?? [])].map((j) => [j.id.slice(0, 1), j.state])) : 'the page does not start'}, writing ${writing}`);
    await sound(when);
  }

  try {
    await step('the start', () => begin());
    await step('idle', () => moment('idle').catch(() => undefined));
    await step('the entry', async () => { asked[ONE]!++; await tab!.practice!.save(ANA, ONE).catch(() => undefined); });
    quiet = true;
    for (const tap of taps) {
      await step(tap, async () => {
        const practice = tab!.practice!;
        if (tap === 'reload') { unseen(live); return reload(); }
        if (tap === 'other') { asked[TWO]!++; await practice.save(BEA, TWO).catch(() => undefined); return; }
        const open = question();
        if (tap === 'found' || tap === 'last') {
          if (!open) return;
          if (open.id) asked[open.id]!++;
          const found = tap === 'found' && open.usable;
          if (found) { adopted = true; if (twin) most[ONE] = Math.max(1, checker.rows(open.files!.filter(([f]) => book.some(([b]) => b === f))).filter((r) => readable(r.values.NOMCLI!) === 'SAMPLE, ANA').length); }
          // Every change that is only in the book as it was found goes with this choice.
          else for (const c of changes) if (!c.given && open.files && c.there(open.files)) c.given = 'choice';
          await practice.choose(found ? 'found' : 'last');
          return;
        }
        asked[ONE]!++;
        await practice.save(ANA, ONE).catch(() => undefined);
      });
    }
  } catch (error) { broken.add(error instanceof Error ? error.message : String(error)); }
  tab?.practice?.close();
  db.close();
  return [...broken];
}
