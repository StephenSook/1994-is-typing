import type { Form, JobInSnapshot, ReceiptView } from '@1994/contract';
import { expect, it, vi } from 'vitest';
import learned from '../../../../programs/sccv/form.json';
import { atRest, openNow } from '../../src/app/now';
import { customer } from '../../src/app/programs/sccv';
import { closingList, nameIn } from '../../src/extras/closing';
import { asText, coverFor, lastBoxOf } from '../../src/extras/covered';
import { KEPT, watchList } from '../../src/extras/gone';
import { lostLetters } from '../../src/extras/lost';
import { linesOf, pickVoice, sayLines, spoken } from '../../src/extras/speech';
import type { Tape } from '../../src/extras/tape';
import { say } from '../../src/extras/words';
import { en, type Key } from '../../src/extras/words/en';
import { openSession, type Mine } from '../../src/session';
import { languages } from '../../src/words';
import { box, screen } from './old-screen';

const form = learned as unknown as Form;
const receipt = (fields: ReceiptView['fields'], more: Partial<ReceiptView> = {}): ReceiptView => ({ jobId: 'a', place: 'cloud', kind: 'add', rev: 2, device: 'Phone', ms: 1, hidden: false, fields, ...more });

it('names the box that lost letters, and only from the receipt', () => {
  const found = lostLetters(receipt([
    { key: 'name', asked: 'SAMPLE, ANNABELLA', found: 'SAMPLE, ANNA' }, { key: 'city', asked: 'S\u00c3O', found: 'SAO' }, { key: 'state', asked: 'PE', found: 'PE' },
    { key: 'phone', asked: '123' }, { key: 'code', asked: '1', found: '2' },
  ]), form.fields.filter((f) => f.key !== 'code'));
  expect(found).toEqual([{ key: 'name', asked: 'SAMPLE, ANNABELLA', found: 'SAMPLE, ANNA', missing: 5, cut: true }, { key: 'city', asked: 'S\u00c3O', found: 'SAO', missing: 0, cut: false }]);
  expect(lostLetters(undefined, form.fields)).toEqual([]);
});

it('reads the words of the file, never those that were asked', () => {
  const all = receipt([{ key: 'name', asked: 'typed', shown: 'shown', found: 'IN THE FILE' }, { key: 'city', asked: '', found: '' }, { key: 'code', asked: '7', found: '7' }]);
  const seen = form.fields.filter((f) => f.key !== 'code').map((f) => ({ ...f, label: f.key }));
  expect(linesOf(all, seen)).toEqual([{ key: 'name', label: 'name', value: 'IN THE FILE' }]);
  // Somebody who emptied a box of an old record wants to hear that it is empty.
  expect(linesOf({ ...all, kind: 'edit' }, seen).map((l) => l.key)).toEqual(['name', 'city']);
  expect([spoken('50010000'), spoken('12 RUA'), spoken('0019-5550101')]).toEqual(['5 0 0 1 0 0 0 0', '12 RUA', '0 0 1 9-5 5 5 0 1 0 1']);
});

it('takes only a voice of this device, in the language of the page', () => {
  const voice = (lang: string, localService = true, name = lang) => ({ lang, localService, name, default: false, voiceURI: name });
  expect(pickVoice([voice('en-US'), voice('es-ES')], 'es')?.lang).toBe('es-ES');
  expect(pickVoice([voice('pt-PT'), voice('pt_BR')], 'pt-BR')?.lang).toBe('pt_BR');
  expect(pickVoice([voice('ar-SA', false), voice('en-US')], 'ar')).toBeUndefined();
  expect(pickVoice([], 'en')).toBeUndefined();
});

it('when the voice breaks off, nothing that was still to come is said', () => {
  class Utterance { onerror?: () => void; onend?: () => void; constructor(readonly text: string) {} }
  let queue: Utterance[] = [];
  const end = vi.fn();
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  vi.stubGlobal('speechSynthesis', { speak: (one: Utterance) => void queue.push(one), cancel: () => { const all = queue; queue = []; for (const one of all) one.onerror?.(); } });
  sayLines({ lang: 'en-US' } as SpeechSynthesisVoice, ['a', 'b', 'c'].map((key) => ({ key, words: key })), { line: () => undefined, end });
  expect(queue).toHaveLength(3);
  queue.shift()!.onerror!();
  expect([queue.length, end.mock.calls.length]).toEqual([0, 1]);
  vi.unstubAllGlobals();
});

it('covers a hidden box over its whole width, and only in a picture that is surely the form', () => {
  const cover = coverFor(customer);
  const open = cover(screen('form-open', { code: '  917', group: 'N' }))!;
  expect(open.empty).toBe(true);
  const text = asText(open.picture);
  expect(text).not.toContain('917');
  expect(text).toContain('*****');
  expect(text).not.toContain('******');
  expect(cover(screen('form-open', { name: 'ANN' }))!.empty).toBe(false);
  expect([cover(screen('main-menu')), cover(screen('box-name'))?.empty]).toEqual([undefined, false]);
  // Without the label of a hidden box nobody knows where its value stands.
  const torn = screen('form-open', { code: '  917' });
  const [row, col] = box('code');
  torn.cells.fill(32, row * 80, row * 80 + col);
  expect(cover(torn)).toBeUndefined();
});

it('the last box for the helper is one that the person may see', () => {
  const tape = (...keys: string[]) => ({ shots: keys.map((key) => ({ box: key })) }) as unknown as Tape;
  const seen = customer.fields.filter((f) => f.key !== 'group');
  expect([lastBoxOf(tape('name', 'state', 'group'), seen), lastBoxOf(tape('name'), seen), lastBoxOf(tape(), seen), lastBoxOf(undefined, seen)].map((l) => [l.box?.key, l.hiddenAfter])).toEqual([['state', true], ['name', false], [undefined, false], [undefined, false]]);
});

const NOON = Date.UTC(2026, 11, 31, 12);
const HOUR = 3600000;
const SHOP = 'shop-one';
const entry = (id: string, at: number | undefined, more: Partial<Mine> = {}): Mine => ({ id, kind: 'add', formId: 'customer', formVersion: 1, values: { name: id }, send: {}, at, shopId: SHOP, ...more });
const answers = (...ids: string[]) => new Map(ids.map((id): [string, JobInSnapshot] => [id, { id, kind: 'add', state: 'saved', stateVersion: 3, receipt: receipt([]) }]));
const said = (out = '') => (id: string) => (id === out ? 'dropped' : 'other');
const listOf = (mine: Mine[], { at = NOON, zone = 'UTC', out = '', more = {} as Partial<Parameters<typeof closingList>[0]> } = {}) => closingList({ mine, page: null, answers: answers('new', 'old'), shopId: SHOP, ...more }, at, zone, said(out));

it('the closing list has the entries of today, and every older one that still waits', () => {
  const list = listOf([entry('new', NOON - HOUR), entry('waits', NOON - 2 * HOUR), entry('example', NOON, { sample: true }), entry('undo', NOON, { kind: 'undo' }), entry('out', NOON - HOUR), entry('old waits', NOON - 30 * HOUR), entry('old', NOON - 30 * HOUR)], { out: 'out' });
  expect(list.rows.map((r) => [r.entry.id, r.is])).toEqual([['old waits', 'open'], ['waits', 'open'], ['new', 'over'], ['out', 'over']]);
  expect([list.oldest, list.open, list.unknown, list.short]).toEqual([NOON - 30 * HOUR, 2, [], false]);
  // One of before this list has no time, so nobody can say how long the oldest waits.
  expect(listOf([entry('x', undefined), entry('waits', NOON)])).toMatchObject({ oldest: undefined, open: 2 });
});

it('the closing list is only about the shop that is here now', () => {
  const mine = [entry('theirs', NOON, { shopId: 'shop-two', tried: true }), entry('new', NOON), entry('before any shop', NOON, { shopId: undefined })];
  expect(listOf(mine).rows.map((r) => r.entry.id)).toEqual(['before any shop', 'new']);
});

it('an entry without an answer is no entry that waits', () => {
  const list = listOf([entry('no answer', NOON - 50 * HOUR, { taken: true }), entry('went out', NOON - 40 * HOUR, { tried: true }), entry('waits', NOON - HOUR)]);
  expect(list.rows.map((r) => [r.entry.id, r.is])).toEqual([['waits', 'open'], ['no answer', 'unknown'], ['went out', 'unknown']]);
  expect(list).toMatchObject({ open: 1, oldest: NOON - HOUR, unknown: ['no answer', 'went out'] });
});

it('the day is the day of the zone that the list names', () => {
  // 11:59 in the evening in New York, and two minutes later. In Los Angeles that is one day.
  const at = Date.UTC(2026, 0, 2, 4, 59);
  const one = (zone: string) => listOf([entry('new', at)], { at: at + 120_000, zone }).rows.length;
  expect([one('America/Los_Angeles'), one('America/New_York')]).toEqual([1, 0]);
  const words = say('en', en);
  expect([words.time(at, 'America/Los_Angeles').replace('\u202f', ' '), words.day(at, 'Asia/Tokyo'), words.zone('America/Los_Angeles')]).toEqual(['8:59 PM', 'January 2, 2026', 'Pacific Time']);
});

it('an entry is named by its visible name, and never by the number of the customer', () => {
  const row = { key: '917', rowVersion: 1, seenHash: 'a'.repeat(64) };
  const seen = customer.fields.filter((f) => f.key !== 'code');
  const name = (more: Partial<Mine>) => nameIn(entry('x', NOON, { kind: 'edit', row, ...more }), seen);
  expect([name({ values: { phone: '', name: 'Ann' } }), name({ values: { phone: '' }, was: { name: 'BEA' } }), name({ values: { phone: '', code: '917' } })]).toEqual(['Ann', 'BEA', undefined]);
});

it('says that earlier entries of today are missing exactly when this phone has let go of one', () => {
  const kept = new Map<string, string>();
  const open = () => openSession(() => ({ getItem: (n) => kept.get(n) ?? null, setItem: (n, v) => void kept.set(n, v), removeItem: (n) => void kept.delete(n) }));
  let session = open();
  const store = openNow({ ...atRest(true, [], 0), shopId: SHOP });
  const stop = watchList(store, session);
  const put = (...args: Parameters<typeof entry>) => { session.remember(entry(...args)); store.set({ mine: session.mine() }); };
  const short = (at = NOON) => closingList(store.get(), at, 'UTC', said()).short;
  // Thirteen that never left the phone are all still here.
  for (let i = 0; i <= KEPT; i++) put(`unsent ${i}`, NOON - 24 * HOUR);
  expect([session.mine().length, short()]).toEqual([KEPT + 1, false]);
  for (let i = 0; i < KEPT; i++) put(`e${i}`, NOON, { taken: true });
  expect(short()).toBe(false);
  put('one more', NOON + 1, { taken: true });
  expect(session.mine().some((e) => e.id === 'e0')).toBe(false);
  expect([short(), short(NOON + 24 * HOUR)]).toEqual([true, false]);
  stop();
  // Also after a reload, and not in another shop.
  session = open();
  const again = openNow({ ...atRest(true, session.mine(), 0), shopId: SHOP });
  const end = watchList(again, session);
  expect(again.get().gone?.()).toBe(NOON);
  again.set({ shopId: 'shop-two' });
  expect(again.get().gone?.()).toBeUndefined();
  end();
});

it('ages are said in the words of the language', () => {
  const words = say('en', en);
  expect([0, 12, 60, 135, 60 * 49].map((m) => words.age(m * 60000))).toEqual(['0 minutes', '12 minutes', '1 hour', '2 hours 15 minutes', '2 days']);
});

const slots = (line: string) => line.match(/\{\w+\}/g)?.sort() ?? [];
it('every language of the site has every line, with the same places for words', async () => {
  expect(languages.length).toBe(20);
  for (const lang of languages.filter((l) => l !== 'en')) {
    const { default: words } = await import(`../../src/extras/words/${lang}.ts`) as { default: Record<Key, string> };
    expect(Object.keys(words).sort(), lang).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as Key[]) {
      expect(slots(words[key]), `${lang} ${key}`).toEqual(slots(en[key]));
      expect(words[key].trim(), `${lang} ${key}`).not.toBe('');
      expect(words[key], `${lang} ${key}`).not.toMatch(/[\u2013\u2014\u201c\u201d]/);
    }
  }
});
