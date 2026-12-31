import { expect, it } from 'vitest';
import { paste } from '../../src/phone/paste';
import { form } from './recorded';

it('fills by content even when the phone comes before the address', () => {
  expect(paste(form, 'Maria Silva, 404 555 0100, 12 Oak St, extra words')).toEqual({
    boxes: {
      name: { value: 'Maria Silva', confidence: 'sure' },
      phone: { value: '4045550100', confidence: 'sure' },
      address: { value: '12 Oak St', confidence: 'sure' },
    },
    unused: ['extra words'],
  });
});
it('returns missing and unsure without losing text or overwriting a box', () => {
  expect(paste(form, '4045550100, 4045550101')).toMatchObject({
    boxes: { name: { confidence: 'missing' }, phone: { value: '4045550100' } }, unused: ['4045550101'],
  });
  expect(paste(form, 'José, maybe here')).toMatchObject({
    boxes: { name: { confidence: 'unsure', value: 'José' }, address: { confidence: 'unsure', value: 'maybe here' } },
  });
});
it('keeps decimal commas, labels, dates and leftovers', () => {
  expect(paste(form, 'Crédito: 12,30\n3/2/27; Name: Ana, ???: unassigned')).toMatchObject({
    boxes: { credit: { value: '12,30' }, since: { value: '3/2/27' }, name: { value: 'Ana' } },
    unused: ['???: unassigned'],
  });
});
it('does not treat numbers next to a name as decimal fractions', () => {
  expect(paste(form, 'Ana,12 Oak St,404 555 0100')).toMatchObject({
    boxes: { name: { value: 'Ana' }, address: { value: '12 Oak St' }, phone: { value: '4045550100' } },
  });
});
it('an empty phone pattern is not a filled phone', () => {
  expect(paste(form, 'Phone: ()-').unused).toEqual(['Phone: ()-']);
});

it('keeps a minus and date separators even in patterned boxes', () => {
  const fields = form.fields.map(f => {
    const mask = f.kind === 'date' ? '99/99/99' : f.kind === 'number' ? '9999' : f.box.mask;
    return { ...f, box: { ...f.box, mask } };
  });
  expect(paste({ ...form, fields }, 'Credit: -1234; 12-05-1994').boxes).toMatchObject({
    credit: { value: '-1234', confidence: 'unsure' },
    since: { value: '12-05-1994', confidence: 'sure' },
  });
});
it('does not turn a large negative amount into a phone number', () => {
  expect(paste(form, '-1234567').boxes).toMatchObject({ credit: { value: '-1234567', confidence: 'unsure' } });
});
it.each(['12,345', '1,234', '1.234', '1,234,567', '1,234.56'])('keeps %s together and asks the reader', value => {
  const fields = form.fields.map(f => f.kind !== 'number' ? f : {
    ...f, box: { ...f.box, number: { ...f.box.number!, places: 3 } },
  });
  expect(paste({ ...form, fields }, value + ', name: Ana')).toEqual({
    boxes: { credit: { value, confidence: 'unsure' }, name: { value: 'Ana', confidence: 'sure' } },
    unused: [],
  });
});
it('keeps all eight places of a decimal comma', () => {
  const credit = form.fields.find(f => f.kind === 'number')!;
  const box = { ...credit.box, number: { ...credit.box.number!, places: 8 } };
  expect(paste({ ...form, fields: [{ ...credit, box }] }, 'Credit: 1,23456789').boxes.credit)
    .toEqual({ value: '1,23456789', confidence: 'sure' });
});
