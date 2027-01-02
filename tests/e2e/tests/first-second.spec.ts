// The first second of a visit: only the first scripts are there. The form works already, and no word on it is empty.
import { expect, test } from './shop.ts';

for (const locale of ['en-US', 'pt-BR', 'ar']) {
  test.describe(locale, () => {
    test.use({ locale });
    test('the form is filled and sent before any other script is there', async ({ page, shop }) => {
      let give = () => {};
      const held = new Promise<void>((go) => { give = go; });
      const late = new Set<string>();
      const html = await (await page.context().request.get('/')).text();
      await page.route('**/assets/*.js', async (route) => {
        const { pathname } = new URL(route.request().url());
        // A translation is part of the first words of its reader.
        if (!html.includes(pathname) && !/\/(pt-BR|ar|review|rest)-/.test(pathname)) { late.add(pathname); await held; }
        await route.continue();
      });
      await page.goto('/');
      const form = page.locator('.ph');
      await expect(form.locator('.ph-main')).toBeVisible();
      const more = form.locator('.ph-more');
      if (await more.count()) await more.click();
      const empty = await form.evaluate((el) => [...el.querySelectorAll('button, label, h2, [role=status] p, .ph-more > span')].filter((e) => !e.textContent!.trim() && !e.getAttribute('aria-label')).map((e) => e.outerHTML));
      expect(empty).toEqual([]);
      expect(await form.locator('button, label').count()).toBeGreaterThan(5);

      // Save on the empty form says what is missing. That needs its words too.
      await form.locator('.ph-main').click();
      await expect(form.locator('[name=name]')).toBeFocused();
      await expect(form.locator('.ph-row, .ph-rows > *').first()).not.toBeEmpty();
      await form.locator('[name=name]').fill('Sample, Ann');
      await form.locator('[name=postcode]').fill('50010000');
      await form.locator('[name=state]').fill('PE');
      await form.locator('.ph-main').click();
      await expect(form.locator('.answer-title')).toHaveText(/\S/);
      // The others were really on their way and really not here.
      expect(late.size).toBeGreaterThan(1);
      expect((await shop.see()).jobs).toEqual([]);

      give();
      await expect.poll(async () => (await shop.see()).jobs.find((j) => j.values?.name === 'SAMPLE, ANN')?.state, { timeout: 20000 }).toBe('saved');
      if (locale === 'en-US') await expect(shop.answer).toContainText('Saved');
    });
  });
}
