import { expect, it } from 'vitest';
import { atRest, openNow } from '../../src/app/now';
import { customer } from '../../src/app/programs/sccv';
import { lastBox } from '../../src/desk/lastBox';
import { box, job, machine, screen, snapshot } from '../../src/draft-assets/recorded';
import { ID, mine } from './open-page';

/** The page after one recorded screen, with an entry whose words the recording really holds. */
function after(step: string, send: Record<string, string>) {
  const store = openNow({ ...atRest(true, [{ ...mine(), send, values: send }], 0), link: 'open' });
  machine(store)(snapshot(), job(ID, 'typing'), box(ID, 'name', 'started'), screen(step));
  return lastBox(store.get(), customer);
}
const at = (key: string) => customer.fields.find((f) => f.key === key)!.box.at;

it('after the last letter the box typed last is known, and only while the old screen shows it', () => {
  const shown = { name: 'SAMPLE, MARIA', postcode: '13010000' };
  expect(after('question-correct', shown)).toEqual(at('postcode'));
  expect(after('question-correct', { ...shown, postcode: '99999999' }), 'another record is on the screen').toBeUndefined();
  expect(after('main-menu', shown), 'the form is gone').toBeUndefined();
  expect(after('question-correct', {})).toBeUndefined();
});
