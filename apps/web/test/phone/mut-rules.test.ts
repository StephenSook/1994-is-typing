import type { Field } from '@1994/contract';
import { expect, it } from 'vitest';
import { check } from '../../src/phone/rules';
import { form } from './recorded';

it('a four-digit date keeps both ends of the year range and rejects year zero', () => {
  const since = form.fields.find(f => f.key === 'since')!;
  const date = { ...since.box.date!, yearDigits: 4 as const, century: null };
  const field: Field = { ...since, box: { ...since.box, date, maxBytes: 10 } };
  const send = (year: string) => check(field, form.text, '01/01/' + year).send;
  expect(send('0000')).toBeNull();
  expect(send('0001')).toBe('01/01/0001');
  expect(send('9999')).toBe('01/01/9999');
});
