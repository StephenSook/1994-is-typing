import { door } from '../grid/gate.ts';
import { test, expect } from './shop.ts';
import { audit, listen, requestedError } from '../grid/audit.ts';
import { contrast } from '../grid/pixels.ts';

if (process.env.CHROME) test.use({ launchOptions: { executablePath: process.env.CHROME } });
test.use({ viewport: { width: 320, height: 844 } });

test('the grid catches planted faults beside legitimate lookalikes', async ({ page }) => {
  const errors = listen(page);
  await page.setContent(`<!doctype html><html lang="de"><head><title>Probe</title></head><body>
    <main style="font:20px/20px Arial"><p>Name</p><p>aa<br>aa</p>
    <form class="ph" style="display:grid;gap:4px">
      <input style="height:48px" name="name" aria-label="Name"><input style="height:48px" name="address" aria-label="Adresse">
      <input style="height:48px" name="postcode" aria-label="Postleitzahl"><input style="height:48px" name="state" aria-label="Bundesland">
      <button type="button" class="ph-more" aria-expanded="true" style="height:48px">Mehr</button>
      <input style="height:48px" name="phone" aria-label="Telefon">
      <button class="ph-main" style="height:48px">Speichern</button>
    </form>
    <div class="crt"><pre class="crt-words">File Enter Saved</pre></div>
    <div class="old-keys"><button style="width:160px;height:48px" aria-label="Enter, Eingabe"><kbd>Enter</kbd></button></div>
    <p class="answer-title">Gespeichert (\u2068Saved\u2069)</p></main></body></html>`);
  expect(await audit(page, 'de', 100, 'idle')).toEqual([]);
  await page.evaluate(() => {
    document.querySelector('main')!.insertAdjacentHTML('beforeend', `
      <div style="overflow:hidden;width:10px;white-space:nowrap">Gespeichert</div>
      <div style="display:grid"><b style="grid-area:1/1">Test</b><b style="grid-area:1/1">Test</b></div>
      <div class="crt" style="direction:rtl;transform:scaleX(-1)"><button aria-label="Left">Saved</button></div>
      <div class="ph" style="direction:rtl;width:400px"><input aria-label="Name"></div>
      <div style="position:absolute;left:0;top:0;width:100%;height:100%;background:transparent"></div>
      <div style="color:#aaa;background:white">Dieser Text ist kaum lesbar</div>`);
    document.querySelector('.old-keys button')!.setAttribute('aria-label', 'Enter, Left');
    document.querySelector('input')!.focus();
    console.error('planted');
  });
  const problems = await audit(page, 'de', 100, 'saved');
  for (const start of ['scroll ', 'target ', 'direction ', 'mirror ', 'saved outside', 'saved mark', 'clip ', 'overlap ', 'focus covered'])
    expect(problems.some(p => p.startsWith(start)), problems.join('\n')).toBe(true);
  for (const word of ['Left', 'Saved']) expect(problems.some(p => p.endsWith(' ' + word))).toBe(true);
  expect(problems).toContain('english? div.old-keys>button Left');
  expect(errors.some(e => e.startsWith('console planted'))).toBe(true);
  const error = 'console Failed to load resource: the server responded with a status of 404 (Not Found) https://localhost:4194/gate/door';
  expect(requestedError(error, '404')).toBe(true);
  expect(requestedError(error, '429')).toBe(false);
  expect(requestedError(error.replace('gate/door', 'favicon.ico'), '404')).toBe(false);
  await page.evaluate(() => {
    document.body.innerHTML = '<main><p style="background-color:white;color:#aaa">Low contrast text</p></main>';
  });
  const bad = await audit(page, "de", 100, "idle");
  expect(bad.some(f => f.startsWith("axe serious color-contrast")), bad.join("\n")).toBe(true);
  expect(await contrast(page.locator('main p'))).toBeLessThan(4.5);
});

for (const width of [320, 1440]) for (const forcedColors of ['none', 'active'] as const) {
  test('readable tape labels and proof skip link in ' + forcedColors + ' at ' + width, async ({ page, shop }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ forcedColors, reducedMotion: 'reduce' });
    await shop.set({ start: 0, letter: 2 });
    await page.goto('/');
    await page.locator('.answer[data-key=saved]').waitFor();
    await page.locator('.tapes a span').first().waitFor();
    const labels = page.locator('.tapes span:visible');
    expect(await labels.count()).toBeGreaterThan(1);
    for (const label of await labels.all()) {
      const ratio = await contrast(label);
      console.warn(forcedColors, await label.innerText(), ratio);
      expect.soft(ratio, await label.innerText()).toBeGreaterThanOrEqual(4.5);
    }
    const glass = width === 320 ? '.strip' : '.room-glass';
    await page.locator(glass + ' .old').first().evaluate(el => {
      const note = document.createElement('p');
      note.className = 'old-silent';
      note.textContent = '4 s';
      el.append(note);
    });
    const silent = await contrast(page.locator(glass + ' .old-silent'));
    console.warn(forcedColors, 'silent', silent);
    expect(silent).toBeGreaterThanOrEqual(4.5);
    await page.goto('/proof/');
    const skip = page.locator('.skip');
    await skip.focus();
    const ratio = await contrast(skip);
    console.warn(forcedColors, 'skip', ratio);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
}

test('restricted visitor gets the completed steps without a picture', async ({ page, shop }) => {
  await shop.set({ start: 0, letter: 2 });
  await door(page, 'no_screen');
  await expect(page.locator('.strip .old-card')).not.toContainText('The old program is open');
  await expect(page.locator('.strip .old-card li')).toHaveCount(2);
  await expect(page.locator('.strip .old-card li[data-done]')).toHaveCount(2);
  await expect(page.locator('.strip .old-card ul')).not.toContainText('The old program is open');
  await expect(page.locator('.wake, .crt canvas:visible, .crt-words:not(:empty)')).toHaveCount(0);
});

test('the Saved check turns red when the footer goes back below the fields', async ({ page, shop }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await shop.set({ start: 0, letter: 2 });
  await page.goto('/');
  await page.locator('.answer[data-key=saved]').waitFor();
  expect(await audit(page, 'en', 200, 'saved')).toEqual([]);
  await page.evaluate(() => {
    const form = document.querySelector(".ph")!;
    form.append(form.querySelector(".ph-foot")!);
    const original = new CSSStyleSheet();
    original.replaceSync('.ph-foot { order: 0 !important } .strip-glass { height: 200px !important }');
    document.adoptedStyleSheets.push(original);
  });
  expect(await audit(page, 'en', 200, 'saved')).toContain('saved outside viewport');
});
