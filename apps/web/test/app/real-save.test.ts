// One whole real save of S.C.C.V., recorded from the running program, goes through the store and the words of the page.
import { expect, it } from 'vitest';
import { LiveEvent } from '@1994/contract';
import recorded from '@1994/contract/recorded/flows/sccv-add-customer.json';
import { atRest, type Now } from '../../src/app/now';
import { customer, sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { withPage } from '../../src/app/withPage';
import { typedSoFar } from '../../src/desk/oldText';
import { initial, receive } from '../../src/phone/store';
import { loadWords } from '../../src/words';

const events = recorded.value.map((event) => LiveEvent.parse(event));
const id = '0c6a1d8e-3f57-4c9b-8a61-2b7d5e4f1a02';

it('says Saved once, at the very end, and every value is on the old screen before that', async () => {
  const words = await loadWords('en');
  const said: string[] = [];
  const seen = new Map<string, string>();
  let page = initial(events[0]!.shopId);
  let now: Now = atRest(true, [], 0);
  for (const event of events) {
    page = receive(page, event, 0);
    now = { ...now, ...withPage(now, page, customer) };
    said.push(statusOf(now, id, words, sccv).title);
    if (event.t === 'box' && event.phase === 'matched') seen.set(event.key, typedSoFar(page.screen!, customer.fields.find((f) => f.key === event.key)!.box.at));
  }
  expect(events).toHaveLength(155);
  expect(said.map((s, i) => (s === 'Saved' ? i : -1)).filter((i) => i >= 0)).toEqual([154]);
  const receipt = page.jobs.get(id)!.receipt!;
  expect(receipt.fields).toHaveLength(customer.fields.length);
  for (const field of receipt.fields) expect([field.key, seen.get(field.key)!.trim()]).toEqual([field.key, field.shown]);
});
