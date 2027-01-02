import { expect, it } from 'vitest';
import type { BoxRule, Field } from '@1994/contract';
import { check } from '../../src/phone/rules';
import { form } from './recorded';

const field = (key: string, box: Partial<BoxRule> = {}): Field => {
  const f = form.fields.find(f => f.key === key)!;
  return { ...f, box: { ...f.box, ...box } };
};
const text = { ...form.text, provenLetters: form.text.provenLetters + 'éÉ' };
const name = field('name', { letters: 'as_typed' });
const credit = field('credit');
const date = field('since');

it('accent_kept', () => {
  expect(check(field('name', { maxBytes: 4 }), text, 'José')).toMatchObject({ send: 'JOSÉ', problems: [] });
});
it('accent_lost_is_named', () => {
  expect(check(name, form.text, 'José')).toMatchObject({ send: null, problems: [{ code: 'letter', at: 3, letter: 'é' }] });
});
it('letter_that_cannot_fit_is_shown', () => {
  expect(check(name, text, '🦊éñ🦊').problems).toMatchObject([
    { letter: '🦊', at: 0 }, { letter: 'ñ', at: 2 }, { letter: '🦊', at: 3 },
  ]);
});
it('too_long_is_not_cut', () => {
  const value = 'a'.repeat(name.box.maxBytes + 1);
  expect(check(name, text, value)).toMatchObject({ send: null, shown: value, problems: [{ code: 'length' }] });
});
it('empty_required', () => {
  expect(check(name, text, '   ').problems).toEqual([{ code: 'required' }]);
  expect(check(date, text, '')).toMatchObject({ send: '', problems: [] });
});
it('capitals_shown_before_save', () => {
  expect(check(field('name'), text, 'Maria')).toMatchObject({ send: 'MARIA', shown: 'MARIA' });
  expect(check(field('name'), { ...text, provenLetters: form.text.provenLetters + 'é' }, 'é').send).toBeNull();
});
it('unproven_table_plain_letters_only', () => {
  for (const map of ['input', 'screen', 'storage'] as const) {
    const rule = { ...text, [map]: { ...text[map], proof: 'none' } };
    expect(check(name, rule, 'Az 2').send).toBe('Az 2');
    expect(check(name, rule, 'é.').problems).toMatchObject([{ letter: 'é' }, { letter: '.' }]);
  }
});
it('old_pattern_is_shown', () => {
  expect(check(field('phone'), text, '4045550100')).toMatchObject({ send: '4045550100', shown: '(4045)550-100' });
  const mixed = field('name', { mask: 'A9-X' });
  expect(check(mixed, text, 'é1.').shown).toBe('É1-.');
  for (const bad of ['1A.', 'AA.', 'A123']) expect(check(mixed, text, bad).send).toBeNull();
});
it('a pattern may be written with its own marks or with spaces', () => {
  const postcode = field('name', { mask: '99999-999', maxBytes: 9 });
  for (const written of ['13010000', '13010-000', '13010 000', ' 13010-000 ']) expect(check(postcode, text, written)).toEqual({ send: '13010000', shown: '13010-000', problems: [] });
  expect(check(postcode, text, '13010-0000').problems).toEqual([{ code: 'mask' }]);
});
it('a number with a pattern may be written with its marks, and is shown as the old screen shows it', () => {
  const postcode: Field = { ...field('credit', { mask: '99999-999', maxBytes: 8, number: { decimal: '.', places: 0, stored: 'dbf-N' } }), kind: 'number' };
  for (const written of ['13010000', '13010-000', '13010 000']) expect(check(postcode, text, written)).toEqual({ send: '13010000', shown: '13010-000', problems: [] });
  expect(check(postcode, text, '13010-0000').send).toBeNull();
  expect(check(postcode, text, '13a').problems).toMatchObject([{ code: 'number' }]);
});
it('a number loses its first zeros, as in the old file, and the person sees it before Save', () => {
  const postcode: Field = { ...field('credit', { mask: '99999-999', maxBytes: 8, number: { decimal: '.', places: 0, stored: 'dbf-N' } }), kind: 'number' };
  expect(check(postcode, text, '01310-100')).toEqual({ send: '1310100', shown: '1310-100', problems: [] });
  expect(check(credit, text, '007')).toMatchObject({ send: '7,00' });
  expect(check(credit, text, '0')).toMatchObject({ send: '0,00' });
});
it('small letters go in as capitals, so only the capitals must be proven', () => {
  const capitals = { ...text, provenLetters: 'AB\u00c9 ' };
  expect(check(field('name'), capitals, 'ab \u00e9')).toMatchObject({ send: 'AB \u00c9', problems: [] });
  expect(check(field('name'), capitals, 'abc').problems).toEqual([{ code: 'letter', at: 2, letter: 'c' }]);
  expect(check(name, capitals, 'ab').problems, 'a box that keeps small letters needs them proven').toHaveLength(2);
});
it('minus_refused', () => {
  expect(check(credit, text, '-5')).toMatchObject({ send: null, problems: [{ code: 'minus' }] });
  expect(check(credit, text, '-5', { allowMinus: true }).send).toBe('-5,00');
});
it.each([['.', ','], [',', '.']] as const)('rejects a possible thousands mark when the decimal is %s', (decimal, other) => {
  const box = field('credit', { number: { ...credit.box.number!, decimal, places: 3 } });
  expect(check(box, text, '1' + decimal + '234').send).toBe('1' + decimal + '234');
  expect(check(box, text, '1' + other + '23').send).toBe('1' + decimal + '230');
  expect(check(box, text, '1' + other + '234')).toMatchObject({ send: null, problems: [{ code: 'number' }] });
});
it('decimal places are exact and unknown storage fails closed', () => {
  expect(check(credit, text, '12.3').send).toBe('12,30');
  expect(check(credit, text, '0,01').shown).toBe('0,01');
  for (const bad of ['1,234', '12e5', '1,2.3', '10000000']) expect(check(credit, text, bad).send).toBeNull();
  expect(check(field('credit', { number: { ...credit.box.number!, stored: '?' } }), text, '5').send).toBeNull();
});
it('wrong_date', () => {
  for (const bad of ['29/2/27', '0/12/20', '1/13/24', '01/01/1979', '1/1/2080']) expect(check(date, text, bad).send).toBeNull();
  expect(check(date, text, '29/2/00').shown).toBe('29 Feb 2000');
});
it('reader order, century window and old date are distinct', () => {
  expect(check(date, text, '2/3/2027', { order: 'mdy' })).toMatchObject({ send: '03/02/27', shown: '3 Feb 2027' });
  expect(check(date, text, '80-02-03', { order: 'ymd' }).shown).toBe('3 Feb 1980');
  expect(check(date, text, '3/2/79').shown).toBe('3 Feb 2079');
  const unknown = { ...date.box.date!, century: null };
  expect(check(field('since', { date: unknown }), text, '3/2/27').send).toBeNull();
  expect(check(field('since', { date: unknown }), text, '3/2/2027').send).toBeNull();
  const full = field('since', { date: { ...unknown, yearDigits: 4 }, maxBytes: 10 });
  expect(check(full, text, '3/2/2027').send).toBe('03/02/2027');
});
it('choice is checked after capitals', () => {
  const choice: Field = { ...field('name', { choices: ['Y', 'N'] }), kind: 'choice' };
  expect(check(choice, text, 'y').send).toBe('Y');
  expect(check(choice, text, 'x').send).toBeNull();
});
it('retains closing literals and does not invent a separator after a partial group', () => {
  const group = field('name', { mask: '(99)' });
  expect(check(group, text, '12').shown).toBe('(12)');
  expect(check(field('phone'), text, '4045550').shown).toBe('(4045)550');
});
it('checks calendar dates in the calendar of the box', () => {
  const calendar = (calendar: 'buddhist' | 'persian') =>
    field('since', { date: { ...date.box.date!, calendar, yearDigits: 4, century: null }, maxBytes: 10 });
  expect(check(calendar('buddhist'), text, '29/2/2567').shown).toBe('29 Feb 2567');
  expect(check(calendar('persian'), text, '31/6/1403').send).toBe('31/06/1403');
  expect(check(calendar('persian'), text, '31/7/1403').send).toBeNull();
});
it('bad structured input still names each unsupported letter', () => {
  expect(check(credit, text, '12ñ').problems).toContainEqual({ code: 'letter', letter: 'ñ', at: 2 });
});
it('matches structured values to their own mask without doubling the punctuation', () => {
  expect(check(field('since', { mask: '99/99/99' }), text, '3/2/27')).toMatchObject({ shown: '3 Feb 2027', send: '03/02/27' });
  expect(check(field('credit', { mask: '99,99' }), text, '12.3').shown).toBe('12,30');
  expect(check(field('credit', { mask: '99,99' }), text, '12.3').send).toBe('12,30');
});

it('a minus is never thrown away as a mark of the pattern', () => {
  const whole = (mask: string): Field => ({ ...field('credit', { mask, maxBytes: 9, number: { decimal: '.', places: 0, stored: 'dbf-N' } }), kind: 'number' });
  for (const mask of ['99999', '99999-999', '99.999']) for (const written of ['-12', ' -12', '\u221212']) expect(check(whole(mask), text, written), `${written} in ${mask}`).toMatchObject({ send: null, problems: expect.arrayContaining([{ code: 'minus' }]) });
  // Old account books write it behind the number.
  expect(check(whole('99999'), text, '12-').problems).toContainEqual({ code: 'minus' });
  // In its own place it is a mark, also while the person is still writing.
  expect(check(whole('99999-999'), text, '13010-000').send).toBe('13010000');
  expect(check(whole('99999-999'), text, '13010-').send).toBe('13010');
  expect(check(whole('99999'), text, '-12', { allowMinus: true }).send).toBe('-12');
});
