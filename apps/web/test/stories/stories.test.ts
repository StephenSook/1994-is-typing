// The shared stories: what this page says after the same things happened. The phones answer the same file. See packages/contract/stories/README.md.
import type { Form, JobInSnapshot, Role, UndoPreview, Vals } from '@1994/contract';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import file from '../../../../packages/contract/stories/stories.json';
import { customer, sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { receiptIds } from '../../src/desk/roomFacts';
import { loadWords } from '../../src/words';
import { device, type Hears } from './device';
import { mine } from '../app/open-page';
import { goneRow, LATER, savedJob, table } from '../app/real-line';
import { deskWord, twoWords } from '../desk-word';
import { notTaken } from '../not-taken';

/** A file with fewer stories than it had is not a file that we agree with. */
const STORIES = 170;
interface Step { do: string; hears?: Hears; seq?: number; headRev?: number; eventNo?: number; rightsVersion?: number; jobs?: unknown[]; job?: unknown; shop?: string; words?: Vals; text?: string; question?: number; seconds?: number; line?: number; entry?: number; hiddenFor?: Partial<Record<string, Role[]>> }
interface Story {
  name: string; about: string; words: Vals; send: Vals; steps: Step[]; say?: string; counts?: { never: number; unknown: number; refused: number };
  asks?: boolean; sends?: number; lines?: number; questions?: number; atOnce?: number; at?: number; values?: boolean; records?: number; tryAgain?: boolean; form?: Vals; leftOut?: string; notWithout?: { has: string; why: string };
}
const stories = file as unknown as Story[];
const KEYS = ['name', 'about', 'words', 'send', 'steps', 'say', 'counts', 'asks', 'sends', 'lines', 'questions', 'atOnce', 'at', 'values', 'records', 'tryAgain', 'form', 'leftOut', 'notWithout'];
const STEP_KEYS = ['do', 'hears', 'seq', 'headRev', 'eventNo', 'rightsVersion', 'jobs', 'job', 'shop', 'words', 'text', 'hiddenFor', 'question', 'seconds', 'line', 'entry'];
/** What a story can need that not every client has. This page has all of it. */
const HAS = new Set(['old_shops']);
/** The states of the page in the words of the file. */
const SAY: Record<string, string> = {
  waiting_on_phone: 'waiting_here', waiting: 'in_line', typing: 'typing', checking: 'checking', saved: 'saved', refused: 'refused', dropped: 'dropped',
  saved_at: 'saved_at', undone_at: 'undone_at', unsure: 'unsure', unknown: 'unsure', set_aside: 'set_aside', undone: 'undone', refreshing: 'checking_again',
};
const SAYS = new Set([...Object.values(SAY), 'sent_no_answer']);
const words = await loadWords('en');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], now: Date.UTC(2027, 0, 1) });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (_, data) => new Uint8Array(createHash('sha256').update(new Uint8Array(data as ArrayBuffer)).digest()).buffer);
  for (const name of ['error', 'warn'] as const) vi.spyOn(console, name).mockImplementation(() => undefined);
});
afterEach(() => { vi.useRealTimers(); Object.defineProperty(navigator, 'onLine', { configurable: true, value: true }); });

it('no story is lost, and none says something that this runner does not know', () => {
  expect(stories.length).toBeGreaterThanOrEqual(STORIES);
  expect(new Set(stories.map((s) => s.name)).size).toBe(stories.length);
  for (const story of stories) {
    expect(Object.keys(story).filter((key) => !KEYS.includes(key)), story.name).toEqual([]);
    expect(story.steps.flatMap((step) => Object.keys(step).filter((key) => !STEP_KEYS.includes(key))), story.name).toEqual([]);
    // What is not asked has a reason, and each story asks something.
    if (!story.say || !story.counts) expect(story.leftOut, story.name).toBeTruthy();
    if (story.say) expect(SAYS.has(story.say), story.name).toBe(true);
    expect([story.say, story.asks, story.sends, story.lines, story.values].some((x) => x !== undefined), story.name).toBe(true);
    if (story.notWithout) expect(HAS.has(story.notWithout.has), `${story.name}: ${story.notWithout.why}`).toBe(true);
  }
});

it.each(stories)('$name', async (story) => {
  const own = device(words);
  own.open();
  await own.quiet();
  let id = '';
  /** The numbers of the second entry and of the next ones. */
  const more = new Map<string, string>();
  const phone = () => own.tab.phone;
  /** The number of the entry in the place of its name. What does not fit the contract goes to the page all the same. */
  const real = <T,>(value: T): T => JSON.parse(JSON.stringify(value).replace(/id:J\d?/g, (name) => more.get(name) ?? id)) as T;
  const jobOf = (value: unknown) => real(value) as JobInSnapshot;
  const type = async (values: Vals) => { for (const [key, value] of Object.entries(values)) await own.does(() => phone().change(key, value)); };
  const take = () => own.does(() => (phone().ended ? phone().intoNewShop() : phone().changeIt()));
  const heard = ({ hears }: Step) => ({ ...hears!, ...(hears!.job && { job: jobOf(hears!.job) }) });

  async function play(step: Step) {
    switch (step.do) {
      case 'save': {
        if (step.entry) await own.does(() => phone().another());
        await type(story.words);
        await own.does(() => phone().save());
        if (step.entry) more.set(`id:J${step.entry}`, phone().entry!.id);
        else id = phone().entry!.id;
        expect(phone().entry!.send).toEqual(story.send);
        return;
      }
      case 'list': {
        await own.does(() => phone().another());
        await own.does(() => phone().showAll());
        const rows = phone().rows.map((m) => m.id);
        for (const entry of [id, ...more.values()]) expect(rows, 'the row can be seen').toContain(entry);
        return;
      }
      case 'undo': return own.undo(id, heard(step));
      case 'send': return own.send(heard(step));
      case 'send_starts': return own.sendStarts();
      case 'send_ends': return own.sendEnds(heard(step));
      case 'read': return own.read(heard(step));
      case 'read_starts': return own.readStarts();
      case 'read_ends': return own.readEnds(heard(step), step.question);
      case 'snapshot': return own.machine({ t: 'snapshot', seq: step.seq, headRev: step.headRev, eventNo: step.eventNo, rightsVersion: step.rightsVersion ?? 1, power: 'on', paused: false, jobs: step.jobs!.map(jobOf) }, false, step.line);
      case 'event': {
        if (step.shop && step.shop !== 'other') throw Error(`A shop that this runner does not know: ${step.shop}`);
        return own.machine({ t: 'job', seq: step.seq, headRev: step.headRev, ...jobOf(step.job) }, !!step.shop, step.line);
      }
      case 'form': {
        const form: Form = { ...customer, fields: customer.fields.map((f) => ({ ...f, hiddenFor: step.hiddenFor![f.key] ?? f.hiddenFor })) };
        return own.does(() => own.tab.now.set({ form }));
      }
      case 'here': return own.machine({ t: 'here', seq: step.seq }, false, step.line);
      case 'find_starts': return own.findStarts();
      case 'find_ends': return own.findEnds(step.hears!);
      case 'breaks': return own.breaks();
      case 'noise': return own.noise(real(step.text!));
      case 'wait': return own.wait(step.seconds!);
      case 'shop_ends': return own.end();
      case 'join': return own.join();
      case 'close': return own.close();
      case 'open': own.open(); return own.quiet();
      case 'offline': return own.online(false);
      case 'online': return own.online(true);
      case 'look': return own.does(() => phone().show(id));
      case 'back': return own.does(() => phone().another());
      case 'take': if (phone().entry?.id !== id) await own.does(() => phone().show(id)); return take();
      case 'clear': return type(Object.fromEntries(Object.keys(phone().draft.values).map((key) => [key, ''])));
      case 'type': return type(step.words ?? story.words);
      case 'try_again': return own.does(() => (phone().status?.key === 'unknown' ? phone().askAgain() : phone().tryAgain()));
      default: throw Error(`A step that this runner does not know: ${step.do}`);
    }
  }
  for (const [n, step] of story.steps.entries()) {
    // The stories name no question of a client. Here the page asks if it may be typed twice before a forgotten entry goes, and the person wants it.
    if (step.do.startsWith('send') && phone().twice) await own.does(() => phone().sendTwice());
    await play(step).catch((error: unknown) => { throw Error(`Step ${n + 1}, ${step.do}: ${String(error)}`, { cause: error }); });
    expect(twoWords(own.tab.now.get(), words), `step ${n + 1}, ${step.do}`).toEqual([]);
  }

  const { now, session } = own.tab;
  if (story.say) {
    expect(now.get().mine.map((m) => m.id), 'the entry is in the list').toContain(id);
    const { key, title } = statusOf(now.get(), id, words, sccv);
    const say = title === words.t('checkArrived') ? 'sent_no_answer' : SAY[key] ?? key;
    expect(say, story.about).toBe(story.say);
    if (phone().entry?.id === id) expect(phone().status?.title).toBe(title);
    // Nothing else on the page knows of a saved entry when the form does not.
    const has = receiptIds(now.get()).has(id);
    if (say === 'saved_at') expect(has && story.values === false).toBe(false);
    else expect(has).toBe(say === 'saved');
  }
  if (story.counts) expect(notTaken(session.entries()), story.about).toEqual(story.counts);
  if (story.sends !== undefined) expect(own.sent, story.about).toHaveLength(story.sends);
  if (story.lines !== undefined) expect(own.lines, story.about).toBe(story.lines);
  if (story.questions !== undefined) expect(own.asked, story.about).toHaveLength(story.questions);
  if (story.atOnce !== undefined) expect(own.atOnce, story.about).toBe(story.atOnce);
  const status = statusOf(now.get(), id, words, sccv);
  if (story.values !== undefined) expect(now.get().valuesShown, story.about).toBe(story.values);
  if (story.records !== undefined) expect(own.found, story.about).toBe(story.records);
  if (story.at !== undefined) expect(status.at, story.about).toBe(own.asked[story.at - 1]);
  if (story.tryAgain !== undefined) expect(!!status.shopSilent, story.about).toBe(story.tryAgain);
  if (story.form) expect(Object.fromEntries(Object.entries(phone().draft.values).filter(([, value]) => value)), story.about).toEqual(story.form);
  for (const { values } of own.sent) expect(values).toEqual(story.send);
  if (story.asks !== undefined) {
    if (phone().entry || !Object.values(phone().draft.values).some(Boolean)) { await own.does(() => phone().show(id)); await take(); }
    expect(phone().draft.values).toMatchObject(story.words);
    await own.does(() => phone().save());
    // It asks, or it takes the entry. Anything else is no answer to this question.
    expect([phone().doubt, !!phone().entry], story.about).toEqual([story.asks, !story.asks]);
  }
  own.close();
});

it('a yes to an undo gets its answer, and the phone and the desk have one word for both entries', async () => {
  const own = device(words);
  own.open();
  await own.quiet();
  await own.does(() => { for (const [key, value] of Object.entries(mine().send)) own.tab.phone.change(key, value); });
  await own.does(() => own.tab.phone.save());
  const { id, send } = own.tab.phone.entry!;
  const job: JobInSnapshot = { ...savedJob({ id, send }) };
  await own.send({ answer: 'job', job });
  await own.machine({ ...table([job], 8), seq: 1 }, false);
  const preview: UndoPreview = { previewId: crypto.randomUUID(), targetJobId: id, expectedHead: 8, gone: [goneRow], laterJobs: 0, endsAt: LATER };
  await own.undo(id, { answer: 'records', records: preview as never });
  await own.read({ answer: 'job', job });
  const undo = await own.yes(preview, { answer: 'job', job: { id: 'id:asked', kind: 'undo', state: 'waiting', stateVersion: 1, queuePosition: 0 } });
  const said = (one: string) => statusOf(own.tab.now.get(), one, words, sccv).key;
  expect([said(id), said(undo)]).toEqual(['saved', 'waiting']);
  expect([deskWord(own.tab.now.get(), id, words), deskWord(own.tab.now.get(), undo, words)]).toEqual([words.t('saved'), words.t('waiting')]);
  own.close();
});
