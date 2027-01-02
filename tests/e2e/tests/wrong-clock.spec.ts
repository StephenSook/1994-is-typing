// The battery of an old laptop is empty, so its date is wrong. The page works all the same: no end is measured with that date.
import { expect, test } from './shop.ts';

const HOUR = 3_600_000;
for (const [name, at] of [['three hours ahead', () => Date.now() + 3 * HOUR], ['three hours behind', () => Date.now() - 3 * HOUR], ['in 1994', () => Date.parse('1994-01-04T09:00:00Z')]] as const) {
  for (const date of [true, false]) {
    test(`the date of the computer is wrong, ${name}, and the page ${date ? 'may' : 'may not'} read the time of the shop: it connects, saves, and finds its shop again`, async ({ page, shop }) => {
      let lines = 0;
      page.on('websocket', () => lines++);
      await shop.set({ date });
      await page.clock.setSystemTime(at());
      await shop.afterExample();
      await shop.person('Sample, Battery');
      await shop.save.click();
      await expect(shop.answer).toContainText('Saved');
      expect(lines, 'one line that holds').toBe(1);
      await page.reload();
      await expect(page.getByRole('button', { name: /Battery/ })).toContainText('Saved');
      await shop.person('Sample, Again');
      await shop.save.click();
      await expect(shop.answer).toContainText('Saved');
      const seen = await shop.see();
      expect(seen.opened, 'the same shop').toBe(1);
      expect(seen.jobs).toHaveLength(3);
    });
  }
}

test('the date is set right while the page is open: the next entry is saved too', async ({ page, shop }) => {
  await page.clock.setSystemTime(Date.parse('1994-01-04T09:00:00Z'));
  await shop.afterExample();
  await page.clock.setSystemTime(Date.now());
  await shop.person('Sample, Right');
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
  expect((await shop.see()).opened).toBe(1);
});
