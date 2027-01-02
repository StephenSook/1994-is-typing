// A complete request of every program. The phones answer the same file. See packages/contract/stories/README.md.
import { JobInSnapshot, type Form } from '@1994/contract';
import { expect, it } from 'vitest';
import file from '../../../../packages/contract/stories/programs.json';
import { agrees, isFor, type Sent } from '../../src/phone/match';

const forms = import.meta.glob<Form>('../../../../programs/*/form.json', { eager: true, import: 'default' });

it('there is one of each of the five programs', () => { expect(new Set(file.map((c) => c.program)).size).toBe(5); });

it.each(file)('$program: the whole receipt is Saved, and without any one of its boxes it is not', ({ program, sent, job }) => {
  const form = forms[`../../../../programs/${program}/form.json`]!;
  const receipt = JobInSnapshot.parse(job).receipt!;
  const mine: Sent = { kind: 'add', send: sent as unknown as Sent['send'] };
  const saved = (left: string) => {
    const one = { ...receipt, fields: receipt.fields.filter((f) => f.key !== left) };
    return agrees(one, form) && isFor(one, mine, form);
  };
  expect(receipt.fields.length).toBe(form.fields.length);
  expect(saved('')).toBe(true);
  expect(form.fields.filter((f) => saved(f.key)).map((f) => f.key)).toEqual([]);
});
