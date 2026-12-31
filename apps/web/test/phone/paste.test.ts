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
