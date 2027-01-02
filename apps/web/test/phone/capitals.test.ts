// Camera 3 makes capitals of what goes into its boxes (docs/spikes/eac.md). Our form does it first, and says so before Save.
import { Form } from '@1994/contract';
import { expect, it } from 'vitest';
import { noteFor } from '../../src/phone/view/Note';
import type { PhoneModel } from '../../src/app/usePhone';
import { check } from '../../src/phone/rules';
import { atRest } from '../../src/app/now';
import { loadWords } from '../../src/words';
import { plain } from '../look/see';
import source from '../../../../programs/camera3/form.json';

const form = Form.parse(source);
const name = form.fields.find((f) => f.key === 'name')!;

/** The line above Save while these values stand in the form. */
async function says(values: Record<string, string>, shown = form) {
  const { t } = await loadWords('en');
  const now = { ...atRest(true, [], 0), link: 'open' as const };
  const model = { now: { ...now, phone: { ...now.phone, offline: false }, waiting: 0 }, later: {}, old: '1992', form: shown, draft: { values } };
  const note = noteFor(model as unknown as PhoneModel, t);
  return note && plain(String(note.title));
}

it('Maria and Jos\u00e9 go to Camera 3 in capitals', () => {
  expect(check(name, form.text, 'Maria')).toEqual({ send: 'MARIA', shown: 'MARIA', problems: [] });
  expect(check(name, form.text, 'Jos\u00e9')).toEqual({ send: 'JOS\u00c9', shown: 'JOS\u00c9', problems: [] });
});

it('the form of Camera 3 says so before Save, when a box with letters is written in', async () => {
  for (const written of ['Maria', 'Jos\u00e9']) expect(await says({ name: written })).toBe('1992 turns plain letters into capitals.');
  expect(await says({})).toBeUndefined();
  expect(await says({ phone: '5550199' }), 'a box of digits has no letters').toBeUndefined();
});

it('a form that takes letters as they are typed does not say it', async () => {
  const typed = { ...form, fields: form.fields.map((f) => ({ ...f, box: { ...f.box, letters: 'as_typed' as const } })) };
  expect(await says({ name: 'Maria' }, typed)).toBeUndefined();
});
