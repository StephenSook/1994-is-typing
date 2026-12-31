import type { Form, JobInSnapshot, ReceiptView } from '@1994/contract';
import { expect, it } from 'vitest';
import learned from '../../../../programs/sccv/form.json';
import { closingList, KEPT } from '../../src/extras/closing';
import { coveredText, isForm, lastBoxOf, lastForm } from '../../src/extras/covered';
import type { Tape } from '../../src/extras/tape';
import { lostLetters } from '../../src/extras/lost';
import { linesOf, pickVoice, spoken } from '../../src/extras/speech';
import { say } from '../../src/extras/words';
import { en, type Key } from '../../src/extras/words/en';
import { openSession, type Mine } from '../../src/session';
import { languages } from '../../src/words';
import frames from '../look/frames/sccv.json';

const form = learned as unknown as Form;
const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const screen = (step: string) => {
  const found = frames.screens.find((s) => s.step === step)!;
  return { rows: 25, cols: 80, frame: 1, cells: bytes(found.cells), colours: bytes(found.colours), cursor: [0, 0] as const, table: frames.table };
};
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

it('covers a hidden box over its whole width, and sends no screen that is not the form', () => {
  const open = screen('form-open');
  expect(isForm(open, form.fields)).toBe(true);
  expect(isForm(screen('main-menu'), form.fields)).toBe(false);
  const code = form.fields.find((f) => f.key === 'code')!;
  const [row, col] = code.box.at;
  open.cells.set([...'  917'].map((c) => c.charCodeAt(0)), row * 80 + col);
  expect(coveredText(open, [])).toContain('917');
  const text = coveredText(open, [code]);
  expect(text).not.toContain('917');
  expect(text).toContain('*****');
  expect(text).not.toContain('******');
  const shot = (step: string, at: number) => ({ at, screen: screen(step), state: 'typing' as const });
  const tape: Tape = { jobId: 'a', version: 1, began: 0, whole: true, over: true, shots: [shot('form-open', 1), shot('main-menu', 2)] };
  expect(lastForm(tape, form.fields)?.at).toBe(1);
  const boxes = (...keys: string[]) => ({ ...tape, shots: keys.map((box) => ({ ...shot('form-open', 1), box })) });
  const seen = form.fields.filter((f) => f.key !== 'group');
  expect([lastBoxOf(boxes('name', 'state', 'group'), seen), lastBoxOf(boxes('name'), seen), lastBoxOf(tape, seen)].map((l) => [l.box?.key, l.hiddenAfter])).toEqual([['state', true], ['name', false], [undefined, false]]);
  expect(lastForm({ ...tape, shots: [shot('main-menu', 2)] }, form.fields)).toBeUndefined();
});

const NOON = new Date(2026, 11, 31, 12).getTime();
const HOUR = 3600000;
const entry = (id: string, at: number | undefined, more: Partial<Mine> = {}): Mine => ({ id, kind: 'add', formId: 'customer', formVersion: 1, values: { name: id }, send: {}, at, ...more });
const answers = (...ids: string[]) => new Map(ids.map((id): [string, JobInSnapshot] => [id, { id, kind: 'add', state: 'saved', stateVersion: 3, receipt: receipt([]) }]));

it('the closing list has the entries of today, and every older one that still waits', () => {
  const mine = [entry('new', NOON - HOUR), entry('waits', NOON - 2 * HOUR), entry('example', NOON, { sample: true }), entry('undo', NOON, { kind: 'undo' }), entry('gone', NOON - HOUR), entry('old waits', NOON - 30 * HOUR), entry('old', NOON - 30 * HOUR)];
  const list = closingList({ mine, page: null, answers: answers('new', 'old') }, NOON, (id) => id === 'gone');
  expect(list.rows.map((r) => [r.entry.id, r.open])).toEqual([['old waits', true], ['waits', true], ['new', false], ['gone', false]]);
  expect([list.oldest, list.open, list.short]).toEqual([NOON - 30 * HOUR, 2, false]);
  // One of before this list has no time, so nobody can say how long the oldest waits.
  expect(closingList({ mine: [entry('x', undefined), entry('waits', NOON)], page: null, answers: new Map() }, NOON, () => false)).toMatchObject({ oldest: undefined, open: 2 });
});

it('says that the list can be short exactly when the phone forgets finished entries', () => {
  const kept = new Map<string, string>();
  const session = openSession(() => ({ getItem: (n) => kept.get(n) ?? null, setItem: (n, v) => void kept.set(n, v), removeItem: (n) => void kept.delete(n) }));
  const short = () => closingList({ mine: session.mine(), page: null, answers: new Map() }, NOON, () => false).short;
  for (let i = 0; i < KEPT - 1; i++) session.remember(entry(`e${i}`, NOON, { taken: true }));
  expect([session.mine().length, short()]).toEqual([KEPT - 1, false]);
  session.remember(entry('more', NOON, { taken: true }));
  session.remember(entry('one more', NOON, { taken: true }));
  expect([session.mine().length, short()]).toEqual([KEPT, true]);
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
