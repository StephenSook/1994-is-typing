// What the shop had and then does not have any more, and a browser that has no room at the start. docs/plan/CONTRACT.md, rule 18.
import { expect, it } from 'vitest';
import { each, saved } from './ours';

const on = each(false);

it('the browser has no room for the shop: "Try again" begins again, and then the page has a shop and a way out for its entries', async () => {
  const { w } = on;
  w.open(); w.disk.full = true; await w.quiet(); await w.pass(1000);
  expect(w.tab.now.get().link).toBe('lost');
  w.disk.full = false;
  await w.does(() => w.tab.phone.again());
  await w.pass(3000);
  expect(w.tab.now.get()).toMatchObject({ link: 'open', shopId: [...w.shops.keys()][0] });
  await saved(w);
  expect(w.shops.size).toBe(1);
});
