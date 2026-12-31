import { Form } from '@1994/contract';
import { expect, it } from 'vitest';
import { exampleFor } from '../../src/app/example';
import { customer } from '../../src/app/programs/sccv';
import { dateTyped, fieldsFor, firstBoxes, keysFor, latinDigits, readerFor, yesOrNo } from '../../src/app/reader';
import { check } from '../../src/phone/rules';
import { form as recorded } from '../phone/recorded';

const field = (key: string) => customer.fields.find((f) => f.key === key)!;

it('the form of the guest shop is a form of the contract', () => {
  expect(() => Form.parse(customer)).not.toThrow();
});

it('the person writes a date in the order of their own country', () => {
  expect(readerFor('en', 'en-US')).toEqual({ locale: 'en-US', order: 'mdy' });
  expect(readerFor('en', 'en-GB').order).toBe('dmy');
  expect(readerFor('de', 'en-US')).toEqual({ locale: 'de', order: 'dmy' });
  expect(readerFor('hu', 'hu-HU').order).toBe('ymd');
  expect(readerFor('fa', 'fa-IR').order).toBe('ymd');
});

it('a number pad without a slash can still write a date', () => {
  const type = (keys: string, order: 'dmy' | 'mdy' | 'ymd') => [...keys].reduce((was, key) => dateTyped(was, was + key, order), '');
  expect(type('14031961', 'dmy')).toBe('14/03/1961');
  expect(type('19610314', 'ymd')).toBe('1961/03/14');
  expect(type('3/2/2027', 'dmy')).toBe('3/2/2027');
  // Taking letters away never fights with the person.
  expect(dateTyped('14/03/', '14/03', 'dmy')).toBe('14/03');
  expect(dateTyped('', '14 March', 'dmy')).toBe('14 March');
});

it('a digit too many stays in the box, and the date is refused until the person takes it out', () => {
  const birthday = field('birthday');
  for (const [order, pasted, seen] of [['dmy', '140319619', '14/03/19619'], ['mdy', '0314196112', '03/14/196112'], ['ymd', '196103149', '1961/03/149']] as const) {
    expect(dateTyped('', pasted, order)).toBe(seen);
    expect(check(birthday, customer.text, seen, { order }).problems).toContainEqual({ code: 'date' });
  }
  expect(dateTyped('14/03/1961', '14/03/19619', 'dmy')).toBe('14/03/19619');
});

it('digits of another script become 0 to 9', () => {
  expect(latinDigits('\u06f0\u06f1\u06f9 \u0660\u0665\u0669 \u0966\u096f 0459 a')).toBe('019 059 09 0459 a');
});

it('each box opens the right keys', () => {
  expect(keysFor(field('name'))).toBe('text');
  expect(keysFor(field('phone'))).toBe('tel');
  expect(keysFor(field('postcode'))).toBe('numeric');
  expect(keysFor(field('state'))).toBe('text');
  expect(keysFor(field('birthday'))).toBe('numeric');
  expect(keysFor(recorded.fields.find((f) => f.kind === 'number')!)).toBe('decimal');
});

it('two letters of the old language become yes and no', () => {
  expect(yesOrNo('S', field('group'), customer)).toBe('yes');
  expect(yesOrNo('N', field('group'), customer)).toBe('no');
  expect(yesOrNo('S', { ...field('group'), box: { ...field('group').box, choices: ['S', 'M', 'L'] } }, customer)).toBeUndefined();
  expect(yesOrNo('S', field('group'), { oldLanguage: 'en' })).toBeUndefined();
});

it('four boxes are seen first, and never fewer than the ones that must be filled in', () => {
  expect(firstBoxes(fieldsFor(customer, 'guest')).map((f) => f.key)).toEqual(['name', 'address', 'postcode', 'state']);
  const must = (keys: string[]) => fieldsFor(customer, 'guest').map((f) => ({ ...f, box: { ...f.box, required: keys.includes(f.key) } }));
  expect(firstBoxes(must(['birthday'])).map((f) => f.key)).toEqual(['name', 'address', 'city', 'birthday']);
  expect(firstBoxes(must(fieldsFor(customer, 'guest').map((f) => f.key)))).toHaveLength(9);
});

it('a guest never gets a box that the owner hides', () => {
  const hidden = { ...customer, fields: customer.fields.map((f) => (f.key === 'cic' ? { ...f, hiddenFor: ['guest' as const] } : f)) };
  expect(fieldsFor(hidden, 'guest').map((f) => f.key)).not.toContain('cic');
  expect(fieldsFor(hidden, 'owner').map((f) => f.key)).toContain('cic');
});

it('every example fits the old boxes, in every order of dates and for any form', () => {
  for (const order of ['dmy', 'mdy', 'ymd'] as const) for (const form of [customer, recorded]) for (let turn = 0; turn < 4; turn++) {
    const values = exampleFor(form, form.fields, turn, { order });
    for (const f of form.fields) {
      expect(values[f.key], `${f.key} ${order}`).toBeTruthy();
      expect(check(f, form.text, values[f.key]!, { order }).problems).toEqual([]);
    }
    expect(values.name).toMatch(/^Sample/);
  }
});
