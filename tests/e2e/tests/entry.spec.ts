import { expect, inView, test } from './shop.ts';

test('the example goes in by itself, marked, once for each visitor', async ({ page, shop }) => {
  await page.goto('/');
  await expect(page.locator('.ph-tag')).toHaveText('Example');
  await expect(shop.answer).toContainText('Saved');
  expect((await shop.see()).jobs).toHaveLength(1);
  await page.reload();
  await expect(shop.save).toBeVisible();
  await expect(shop.old).toBeVisible();
  await page.waitForTimeout(400);
  const { jobs, opened } = await shop.see();
  expect([jobs.length, opened]).toEqual([1, 1]);
});

test('a page in the background starts no computer', async ({ page, shop }) => {
  await page.addInitScript(() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }));
  await page.goto('/');
  await expect(shop.save).toBeVisible();
  await page.waitForTimeout(500);
  expect((await shop.see()).asked).toEqual([]);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(async () => (await shop.see()).asked).toContain('door');
});

for (const [width, height] of [[390, 844], [360, 640]] as const) {
  test(`saved_is_in_view_after_the_tap ${width}`, async ({ page, shop }) => {
    await page.setViewportSize({ width, height });
    await shop.afterExample();
    await shop.person();
    await shop.save.click();
    await expect(shop.answer).toContainText('Saved');
    await expect(shop.answer).toContainText('1 new row');
    expect(await inView(page, '.answer-say')).toBe(true);
    expect(await inView(page, '.ph-main')).toBe(true);
  });
}

test('Saved comes only after the check', async ({ shop }) => {
  await shop.afterExample();
  await shop.set({ hold: true });
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('Checking');
  await expect(shop.answer).not.toContainText('Saved');
  await shop.set({ hold: false });
  await expect(shop.answer).toContainText('Saved');
});

test('save_during_the_sample', async ({ page, shop }) => {
  // The example is held at its last check, so the line really waits, however slow this computer is.
  await shop.set({ letter: 40, start: 900, hold: true });
  await page.goto('/');
  await shop.field('Name').fill('Sample, Ann');
  const before = await shop.field('Name').boundingBox();
  await expect.poll(async () => (await shop.see()).jobs[0]?.state).toBe('typing');
  await expect(shop.old).toBeVisible();
  // The example is typed on the old screen, and the form of this person stays where it is.
  expect(await shop.field('Name').boundingBox()).toEqual(before);
  await expect(shop.field('Name')).toBeFocused();
  await expect(shop.field('Name')).toHaveValue('Sample, Ann');
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('Waiting');
  await shop.set({ hold: false });
  await expect(shop.answer).toContainText('Saved', { timeout: 15000 });
  const { jobs } = await shop.see();
  expect(jobs.map((j) => [j.state, j.values?.name])).toEqual([['saved', 'SAMPLE, MARIA'], ['saved', 'SAMPLE, ANN']]);
});

test('every_printed_example_works', async ({ shop }) => {
  await shop.afterExample();
  for (const name of ['SAMPLE, JO\u00c3O', 'SAMPLE, CELINA', 'SAMPLE, MARIA']) {
    await shop.button('Use an example').click();
    await shop.save.click();
    await expect(shop.answer).toContainText('Saved');
    expect((await shop.see()).jobs.at(-1)).toMatchObject({ state: 'saved', values: { name } });
    await shop.button('Add another').click();
  }
});

test('letter_that_cannot_fit_is_shown', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.person('Sample, \u0141ucja');
  await expect(page.getByText(/has no letter \u2068?\u0141/)).toBeVisible();
  await shop.save.click();
  await expect(shop.field('Name')).toBeFocused();
  expect((await shop.see()).jobs).toHaveLength(1);
  await page.getByRole('button', { name: 'Use' }).filter({ hasText: 'L' }).click();
  await expect(shop.field('Name')).toHaveValue('Sample, Lucja');
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
});

test('offline_never_says_saved', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.person();
  await page.context().setOffline(true);
  await shop.save.click();
  await expect(shop.answer).toHaveText(/1 waiting on this phone/);
  await page.waitForTimeout(600);
  await expect(page.locator('.ph')).not.toContainText('Saved');
  await page.context().setOffline(false);
  await expect(shop.answer).toContainText('Saved', { timeout: 15000 });
  expect((await shop.see()).jobs).toHaveLength(2);
});

test('an entry survives a reload while the database is away, and goes once', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.set({ database: 'off' });
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).not.toContainText('Saved');
  await page.reload();
  await expect(page.locator('.last')).toContainText('Sample, Ann');
  await expect(page.locator('.last')).not.toContainText('Saved');
  await shop.set({ database: 'on' });
  await expect(page.locator('.last')).toContainText('Saved', { timeout: 15000 });
  expect((await shop.see()).jobs.filter((j) => j.values?.name === 'SAMPLE, ANN')).toHaveLength(1);
});

test('late_success_after_restore_is_not_shown_as_saved', async ({ page, shop }) => {
  const heard: string[] = [];
  page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => heard.push(String(payload))));
  await shop.afterExample();
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
  // Somebody puts the older copy back while this phone has no line.
  await shop.act('restore', { rev: 2 });
  await shop.act('drop');
  await expect(shop.answer).toContainText('This entry was undone');
  const before = heard.length;
  await shop.act('late');
  // The old good news did reach this page, and a moment later it still says the truth.
  await expect.poll(() => heard.slice(before).some((m) => m.includes('"state":"saved"'))).toBe(true);
  await page.waitForTimeout(200);
  await expect(shop.answer).toContainText('This entry was undone');
  await expect(shop.answer).not.toContainText('Saved');
});

test('stale_phone_after_restore', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.button('More').click();
  await shop.button('Find a record').click();
  await page.keyboard.type('sample');
  await page.keyboard.press('Enter');
  await page.locator('.found button').first().click();
  await expect(shop.field('Address')).toHaveValue('12 RUA DO EXEMPLO');
  // The record goes to another version while this phone still shows the old one.
  const { key } = (await shop.see()).records[0]!;
  await shop.act('change', { key });
  await shop.field('Address').fill('9 Rua Nova');
  await shop.save.click();
  await expect(shop.answer).toContainText('Someone changed this');
  expect((await shop.see()).records.find((r) => r.key === key)?.values.address).toBe('99 RUA OUTRA');
  // The page reads the record anew and shows both. Nothing goes out before the person has seen the other value and saves once more.
  await shop.button('Change it').click();
  const note = page.locator('.ph-note');
  if (await shop.button('Load it again').isVisible()) await shop.button('Load it again').click();
  await expect(note).toContainText('99 RUA OUTRA');
  await expect(note).toContainText('9 Rua Nova');
  await expect(shop.field('Address')).toHaveValue('9 Rua Nova');
  expect((await shop.see()).records.find((r) => r.key === key)?.values.address).toBe('99 RUA OUTRA');
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
  expect((await shop.see()).records.find((r) => r.key === key)?.values.address).toBe('9 RUA NOVA');
});

test('the words of a refusal stay as the old program wrote them', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.set({ end: 'refused' });
  await shop.person();
  await shop.save.click();
  await expect(page.locator('.old-words[lang=pt]').filter({ hasText: 'CODIGO JA CADASTRADO' })).toBeVisible();
  // A screen reader speaks them too, in their own language.
  await expect(page.locator('.ph > [role=status] [lang=pt]')).toHaveText('CODIGO JA CADASTRADO');
  await shop.set({ end: 'saved' });
  await shop.button('Change it').click();
  await expect(shop.field('Name')).toHaveValue('Sample, Ann');
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
});

test('undo shows first what would go', async ({ page, shop }) => {
  await shop.afterExample();
  await shop.person();
  await shop.save.click();
  await expect(shop.answer).toContainText('Saved');
  await shop.button('Undo').click();
  await expect(page.getByRole('group', { name: 'Undo this entry?' })).toContainText('SAMPLE, ANN');
  await page.getByRole('group', { name: 'Undo this entry?' }).getByRole('button', { name: 'Undo' }).click();
  await expect(shop.answer).toContainText('This entry was undone');
});
