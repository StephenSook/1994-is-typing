// One entry, and things that go wrong at chosen moments: somebody types at the old computer, the plug is pulled, the page is loaded again,
// another tab goes on, a screen or a disk cannot be read, an old computer starts slowly or not at all. Then a person taps, also two things at once,
// and while the answer runs the same things can happen. The same few rules are asked after every step.
// The book, the checker and the browser's database code are the real ones. The old program is a stand-in.
import type { LiveEvent } from '@1994/contract';
import type { Checker } from '../../src/local/checker';
import type { Computer, Computers, Seen } from '../../src/local/computer';
import { Stop, type Plan } from '../../src/local/driver';
import { KeepError, openKeep, type Keep, type Question } from '../../src/local/keep';
import type { Files } from '../../src/local/pc.worker';
import { runPractice, type Practice } from '../../src/local/practice';
import { BOXES, readColumn } from '../../src/local/sccv';
import { initial, receive, type Page } from '../../src/phone/store';
import { READ_FIRST, readFirst } from '../../src/phone/view/readFirst';
import { book, customers, DAY, edited, parts, program, shape, typed } from './book';

/** What can happen. own = the desk changes the record that we saved, gone = it deletes that record. slow = it takes a while. noStart = that computer does not start. lost = the disk cannot be read any more. corrupt = the disk comes out with a wrong letter that the screen does not show. shut = the browser's storage fails this once. close = the page leaves the book while it goes on, and opens it again a moment later. both = two entries waited when the page opened. */
export const ACTS = ['phone5', 'phone6', 'add', 'parts', 'ours', 'cut', 'reload', 'tab', 'corrupt', 'noScreen', 'wrongCode', 'stop', 'lost', 'again', 'own', 'gone', 'slow', 'noStart', 'shut', 'close', 'both'] as const;
/** taken = the person takes the book over in another tab, and this one is asleep until then. Nobody tells it. It wakes and goes on where it was. */
export type Act = (typeof ACTS)[number] | 'taken';
/** When. plug = right before a person pulls it, and answer = right after an answer was given. gap = the disk was read and that computer is off, and the next one is not on yet: only the plug and the page can do something. The second word of `open` and `files` is the computer: 1 typed the entry. */
export const MOMENTS = ['idle', 'start', 'answer', 'plug', 'first', 'typing', 'typed', 'open 1', 'opened 1', 'files 1', 'read 1', 'open 2', 'opened 2', 'files 2', 'read 2', 'before keep', 'after keep', 'before put', 'gap'] as const;
export type Moment = (typeof MOMENTS)[number];
export interface Happens { at: Moment; does: Act; nth?: number }
/** looked = the person says that the entry is not in the book. Some of them did not look. The two doubles are double taps on an answer: the second one comes when the next question may stand there. */
export type One = 'found' | 'last' | 'again' | 'looked' | 'reload' | 'other' | 'cut' | 'found twice' | 'last twice';
/** Two of them at once, or one. */
export type Tap = One | [One, One];

const ONE = '11111111-1111-4111-8111-111111111111';
const TWO = '22222222-2222-4222-8222-222222222222';
const ANA = { name: 'Sample, Ana', postcode: '13010000', state: 'SP', group: 'N' };
const BEA = { ...ANA, name: 'Sample, Bea' };
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
const bytes = (files: Files) => JSON.stringify(files.map(([name, b]) => [name, Buffer.from(b).toString('latin1')]));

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
  const ms = { now: 0 }; // the clock of the person
  const first = readFirst(() => ms.now);
  let both = false;
  const inTab = new Set<Question>(); // questions that the storage did not take. They are open in this tab only
  let closing = false; // the page left the book and is not back yet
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
  let dark = false; // a disk could not be read, so the last one that was read is asked about
  let quiet = false; // the other tab meets nothing new
  let open = new Set<string>(); // the questions that were kept, and those that a person answered
  const answered = new Set<string>();
  const under = new Map<string, Change[][]>(); // the answers to a question that are on their way, each with the work of the desk that it gives up
  const slept = new Set<typeof tab>(); // tabs whose book was taken over. What they meet from then on is nobody's
  const lost = new Set<typeof tab>(); // the same, from the moment the other tab had the book
  const claims = new Set<string>(); // what such a tab called saved after that
  let takes = 0;

  const has = (files: Files, find: (r: ReturnType<Checker['rows']>[number]) => boolean) => { try { return checker.rows(files.filter(([f]) => book.some(([b]) => b === f))).some(find); } catch { return false; } };
  const readable = (r: string) => r.trim();
  function desk(what: Act, pc: Box, code: string) {
    const rows = () => checker.rows(pc.files.filter(([f]) => book.some(([b]) => b === f)));
    /** The program gives no number twice. */
    const free = () => String(Math.max(0, ...rows().map((r) => Number(r.key))) + 1);
    const change = (next: Files, there: Change['there']) => { pc.files = next; changes.push({ what, there, pc, ...(pc.lost && { given: 'unseen' }) }); };
    if (what === 'phone5' || what === 'phone6') {
      const [key, phone] = what === 'phone5' ? ['5', '(0019)555-0195'] : ['6', '(0019)555-0196'];
      change(edited(pc.files, key, { TELCLI: phone }), (f) => has(f, (r) => r.key === key && readable(r.values.TELCLI!) === phone));
    } else if (what === 'add') {
      change(typed(pc.files, free(), { NOMCLI: 'SAMPLE, DESK', CEPCLI: '13010001', UFCLI: 'SP', CONSOR: 'N' }), (f) => has(f, (r) => readable(r.values.NOMCLI!) === 'SAMPLE, DESK'));
    } else if (what === 'own' || what === 'gone') {
      const mine = (r: ReturnType<Checker['rows']>[number]) => readable(r.values.NOMCLI!) === 'SAMPLE, ANA';
      const row = checker.rows(pc.files.filter(([f]) => book.some(([b]) => b === f))).find(mine);
      if (!row) return;
      // What the desk did to this record before goes with the record.
      for (const c of changes) if (c.what === 'own' && c.pc === pc) c.given = 'choice';
      if (what === 'own') change(edited(pc.files, row.key, { TELCLI: '(0019)555-0197' }), (f) => has(f, (r) => mine(r) && readable(r.values.TELCLI!) === '(0019)555-0197'));
      else change(pc.files.map(([f, b]) => { if (b !== customers(pc.files)) return [f, b]; const now = b.slice(); const { start, size } = shape(b); now[start + (row.number - 1) * size] = 0x2a; return [f, now]; }), (f) => !has(f, (r) => mine(r) && r.key === row.key && r.number === row.number));
    } else if (what === 'parts') change(parts(pc.files), (f) => f.some(([file, b]) => file === 'CVBPECAS.DBF' && b[3] === 7));
    else { twin = true; pc.files = typed(pc.files, rows().some((r) => r.key === code) ? free() : code, { NOMCLI: 'SAMPLE, ANA', CEPCLI: '13010000', UFCLI: 'SP', CONSOR: 'N' }); }
  }
  /** The computer goes away and nobody could read its disk. What only it knew is gone, and nobody can see that. */
  function unseen(pc: Box | undefined, unwritten = false) {
    // Its disk was read, but the page goes before it is written down. That is the same as not read.
    if (!pc || (pc.off && !unwritten)) return;
    for (const c of changes) if (c.pc === pc && !c.given) c.given = 'unseen';
    if (pc.begun) needsTap.set(current, asked[current]!);
  }
  async function meet(at: Moment, pc?: Box, code = '23') {
    if (quiet) return;
    for (const h of left.filter((x) => x.at === at)) {
      if (--h.nth > 0) continue;
      left.splice(left.indexOf(h), 1);
      if (at === 'gap' && !['cut', 'close', 'taken'].includes(h.does)) continue;
      const box = pc ?? live;
      if (h.does === 'cut') { cuts++; void tab?.practice?.cut(); await wait(0); }
      else if (h.does === 'reload') { unseen(live, at === 'before keep'); await reload(); if (at !== 'idle') await new Promise(() => undefined); } // the page that was there does nothing more
      else if (h.does === 'taken') { if (tab && !closing) { unseen(live, at === 'before keep' || at === 'gap'); takes++; await reload(true); } }
      else if (h.does === 'both') both ||= at === 'idle';
      else if (h.does === 'shut') { if (at.startsWith('before')) throw new KeepError('closed'); }
      else if (h.does === 'close') {
        const old = tab;
        if (!old?.practice || closing) continue;
        closing = true;
        unseen(live, at === 'before keep' || at === 'gap'); // its disk was read, and nothing is written down yet
        old.practice.close();
        gone.add(old);
        setTimeout(() => { void reload(); }, 12); // what was going on goes on
      }
      else if (h.does === 'tab') { tabs++; await elsewhere(); }
      else if (h.does === 'slow') await wait(at === 'start' ? 80 : 15); // an answer that does not wait is done by then
      else if (h.does === 'noStart') { if (at === 'start' && tab?.practice) throw new Error('the program did not start'); }
      else if (h.does === 'again') { asked[ONE]!++; void tab?.practice?.save(ANA, ONE).catch(() => undefined); }
      else if (h.does === 'stop' && !at.includes('keep') && (at !== 'start' || tab?.practice)) throw new Stop('stopped', 'the screen was not what it must be');
      else if (box && !box.off) {
        if (h.does === 'corrupt') { box.corrupt = true; corrupted = true; }
        else if (h.does === 'noScreen') { if (at.includes('keep')) continue; throw new Error('the screen cannot be read'); }
        else if (h.does === 'wrongCode') return 'wrongCode';
        else if (h.does === 'lost') { unseen(box); box.lost = dark = true; }
        else desk(h.does, box, code);
      }
    }
    return undefined;
  }
  const gone = new Set<typeof tab>();
  function computers(own: typeof tab): Computers {
    const moment: typeof meet = async (...all) => (slept.has(own) ? undefined : meet(...all));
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
          start: async (files) => { if (gone.has(own)) broken.add('an old computer was started after the page had left the book'); await moment('start'); if (mine && !mine.off) { mine.off = true; } pc.files = files; given = bytes(files); mine = pc; if (!slept.has(own)) live = pc; },
          type: (plan: Plan) => until(async () => {
            alive();
            await moment('first', pc, checker.decode(plan.code));
            alive();
            if (bytes(pc.files) !== given) throw new Stop('touched', 'somebody worked here');
            pc.begun = true;
            const id = checker.decode(plan.boxes[0]!.want).trim().endsWith('ANA') ? ONE : TWO;
            if (!slept.has(own)) current = id;
            keys[id]!++;
            await moment('typing', pc, checker.decode(plan.code));
            alive();
            const rows = () => pc.files.filter(([f]) => book.some(([b]) => b === f));
            if (checker.rows(rows()).some((r) => r.key === checker.decode(plan.code))) throw new Stop('stopped', 'the customer number is taken');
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
          last: async () => {
            const disk = await until(async () => { alive(); await moment(`files ${which()}`, pc).catch((error: unknown) => { pc.failed = dark = true; throw error; }); alive(); const now = out(pc); pc.off = true; return now; });
            await moment('gap', pc);
            return disk;
          },
          days: async () => { alive(); return DAY; },
          rest: async () => undefined,
          end: () => { if (pc.failed) unseen(pc); pc.off = true; }, // the last look failed, and there is no other
        } satisfies Computer;
      },
      end,
      hold: () => undefined,
      async cut() { let disk: Files | undefined; try { disk = mine && !mine.off ? out(mine) : undefined; } catch { /* nobody can read it */ } end(); return disk; },
    };
  }
  async function begin(meets = true, take = false) {
    const keep = await openKeep(name);
    const own: NonNullable<typeof tab> = { keep };
    const moment: typeof meet = async (...all) => (slept.has(own) ? undefined : meet(...all));
    const slow: Keep = Object.fromEntries(Object.entries(keep).map(([k, f]) => [k, k === 'lost' ? f : async (...a: unknown[]) => {
      const writes = meets && !['shop', 'load', 'here', 'close', 'put'].includes(k);
      if (k === 'close') return (f as () => void)();
      const mine = pages;
      if (meets) writing++;
      try {
        if (writes) await moment('before keep');
        if (meets && k === 'put') await moment('before put');
        const late = lost.has(own);
        const r = await (f as (...b: unknown[]) => Promise<unknown>)(...a);
        if (late && k !== 'shop') broken.add(`a tab whose book was taken over could still ${k}`);
        if (k === 'save' && live?.odd) broken.add('a book was kept although the screen showed another customer');
        if (writes) await moment('after keep');
        return r;
      } catch (error) {
        if (k === 'ask' && error instanceof KeepError && error.why === 'closed' && mine === pages) inTab.add(a[0] as Question);
        throw error;
      } finally { if (meets && mine === pages) writing--; }
    }])) as unknown as Keep;
    const watched: Checker = { ...checker, check: (...q) => { const v = checker.check(...q); passed.add(v.sha); return v; } };
    if (meets) tab = own;
    own.practice = await runPractice({ keep: slow, checker: watched, computers: computers(own), program, book }, {
      pace: 0, dark: 0, retry: 0, take, onEvent(e: LiveEvent) { if (e.t === 'job' && e.state === 'saved' && lost.has(own)) claims.add(e.id); own.page = receive(own.page ?? { ...initial(e.shopId), local: () => true }, e, 0); },
    });
    return own;
  }
  async function reload(take = false) {
    const old = tab;
    pages++;
    writing = 0;
    // Its old computer still runs, but nobody sits there any more.
    if (take) { slept.add(old); live = undefined; } else { old?.practice?.close(); old?.keep.close(); }
    for (const q of inTab) for (const c of changes) if (!c.given && q.files && c.there(q.files)) c.given = 'unseen'; // nobody else ever heard of that question
    inTab.clear();
    await begin(true, take);
    if (take) lost.add(old);
    closing = false;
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
      calm = on && (t || (!closing && !writing)) && (!active || question(at)) ? calm + 1 : 0;
    }
    return calm >= 4;
  }
  const sound = async (when: string) => {
    await db.shop({ shopId: '', deviceId: '' }); // the book that the page opened
    const kept = await db.load();
    const files = kept.head?.files ?? book;
    const candidates = [...kept.questions, ...[...inTab].filter((q) => !answered.has(q.id))].flatMap((q) => (q.files ? [q.files] : []));
    const rows = checker.rows(files);
    const say = (text: string) => { broken.add(`${text} (${when})`); };
    // A tap on an entry that was given up is not written down before its turn. So the page can be ahead, but it never knows nothing.
    for (const { view } of kept.line) {
      const page = tab!.page!.jobs.get(view.id)?.state;
      if (!tabs && !tab!.practice!.lost().has(view.id) && (!page || (view.state === 'waiting' && page !== 'waiting'))) say(`the page did not hear that an entry is ${view.state}: ${page}`);
    }
    for (const id of claims) if (!kept.line.some((e) => e.view.id === id && e.view.state === 'saved')) say('a tab whose book was taken over called an entry saved that is not');
    claims.clear();
    const asks = new Set(kept.questions.map((q) => q.id));
    for (const id of open) if (!asks.has(id) && !answered.has(id)) say('a question went away and nobody answered it');
    open = asks;
    for (const q of kept.questions) if (q.files && !twin && !corrupted && !dark && !changes.some((c) => c.there(q.files!))) say('a question about files in which nobody worked');
    for (const [id, who] of [[ONE, 'SAMPLE, ANA'], [TWO, 'SAMPLE, BEA']] as const) {
      const often = rows.filter((r) => readable(r.values.NOMCLI!) === who).length;
      if (often > most[id]!) say(`${who} is in the book ${often} times`);
      const called = tab!.page!.jobs.get(id)?.state === 'saved';
      if (called !== tab!.practice!.stored().has(id)) say(`${who}: the page and the copy do not say the same`);
      if (!called) continue;
      // As we typed it: without a phone number.
      if (!rows.some((r) => readable(r.values.NOMCLI!) === who && !/\d/.test(r.values.TELCLI!))) say(`${who} is called saved and does not stand in the book as it was saved`);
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
    for (const id of [ONE, TWO]) if (keys[id]! > 2 * Math.max(1, asked[id]!) + cuts + tabs + takes) say(`typed ${keys[id]} times after ${asked[id]} taps`);
  };
  async function step(when: string, work: () => Promise<unknown>) {
    // A page that was loaded again never answers what the one before it was asked.
    await Promise.race([work(), new Promise<void>((done) => { loaded = done; })]);
    if (!(await still())) throw new Error(`the line stands still and asks nobody (${when}): ${tab?.practice ? JSON.stringify([...(tab.page?.jobs.values() ?? [])].map((j) => [j.id.slice(0, 1), j.state])) : 'the page does not start'}, writing ${writing}`);
    await sound(when);
  }

  try {
    await step('the start', () => begin());
    await step('idle', () => meet('idle').catch(() => undefined));
    await step('the entry', async () => {
      asked[ONE]!++;
      const one = tab!.practice!.save(ANA, ONE).catch(() => undefined);
      if (both) { asked[TWO]!++; await tab!.practice!.save(BEA, TWO).catch(() => undefined); }
      await one;
    });
    for (const tap of taps) {
      const both = [tap].flat() as One[];
      await step(both.join(' and '), async () => {
        const practice = tab!.practice!;
        const shown = question(); // what the person sees, for both taps
        const one = async (what: One) => {
          if (what === 'reload') { unseen(live); return reload(); }
          if (what === 'cut') { await meet('plug').catch(() => undefined); cuts++; return practice.cut(); }
          if (what === 'other') { asked[TWO]!++; await practice.save(BEA, TWO).catch(() => undefined); return; }
          if (what === 'again' || what === 'looked') {
            // With a phone number that the desk gave her it is not the same customer to the copy, and only a person can say so. This one looked.
            if (what === 'looked' && has(practice.files(), (r) => readable(r.values.NOMCLI!) === 'SAMPLE, ANA' && /\d/.test(r.values.TELCLI!))) return;
            asked[ONE]!++;
            await practice.save(ANA, ONE, what === 'looked').catch(() => undefined);
            return;
          }
          if (!shown) return;
          if (shown.id) asked[shown.id]!++;
          const twice = what.endsWith('twice');
          const found = what.startsWith('found') && shown.usable;
          // The desk typed the same person, and the person here took that book. What was sent by then is looked for in it. Only what comes later is another customer.
          if (found) { adopted = true; if (twin) most[ONE] = Math.max(most[ONE]!, (asked[ONE] ? 0 : 1) + checker.rows(shown.files!.filter(([f]) => book.some(([b]) => b === f))).filter((r) => readable(r.values.NOMCLI!) === 'SAMPLE, ANA').length); }
          // Every change that is only in the book as it was found goes with this choice.
          const goes = found ? [] : changes.filter((c) => !c.given && shown.files && c.there(shown.files));
          for (const c of goes) c.given = 'choice';
          answered.add(shown.number);
          under.set(shown.number, [...under.get(shown.number) ?? [], goes]);
          const answer = practice.choose(found ? 'found' : 'last', shown.number, asked[ONE] ? [{ id: ONE, values: ANA }] : []); // the phone still has what it sent
          await meet('answer').catch(() => undefined);
          // A book that another tab made old meanwhile cannot be taken any more.
          const no = await answer.then(() => undefined, (error: unknown) => error);
          const others = under.get(shown.number)!.filter((g) => g !== goes);
          under.set(shown.number, others);
          // The storage failed, so nothing was decided, and the same question still stands there.
          // With a second answer behind it, that one decides, and what both give up goes with it.
          if (no instanceof KeepError && question()?.number === shown.number) {
            if (others.length) others[0]!.push(...goes);
            else { answered.delete(shown.number); for (const c of goes) c.given = undefined; }
            return;
          }
          if (no && !String(no).includes('cannot go on')) throw no;
          if (!twice) return;
          // The second tap comes 200 ms later, whatever stands in that place by then.
          first.shows(shown.number); ms.now += READ_FIRST;
          for (let i = 0; i < 20 && !question(); i++) await wait(1);
          const next = question();
          first.shows(next?.number); ms.now += 200;
          if (!next || next.number === shown.number) return;
          first.begins(next.number);
          if (!first.answers(next.number)) return;
          if (next.id) asked[next.id]!++;
          for (const c of changes) if (next.files && c.there(next.files)) broken.add('the second tap of a double tap threw work of the desk away');
          answered.add(next.number);
          await practice.choose('last', next.number).catch(() => undefined);
        };
        await Promise.all(both.map(one));
      });
    }
  } catch (error) { broken.add(error instanceof Error ? error.message : String(error)); }
  for (const one of [tab, ...slept]) one?.practice?.close();
  db.close();
  return [...broken];
}
