// A question to the runner, not a test that stays: where do the keys go that VoiceOver's driver types?
import { execFile } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { macOSActivateId } from '@guidepup/guidepup';
import { voiceOverTest as test, type VoiceOverPlaywright } from '@guidepup/playwright';
import { expect, type Page } from '@playwright/test';

const OUT = join(import.meta.dirname, 'out');
const run = promisify(execFile);
const note = (words: string) => { mkdirSync(OUT, { recursive: true }); appendFileSync(join(OUT, 'spoken-zz-probe.md'), `${words}\n`); };
const ask = async (script: string) => {
  try { return (await run('/usr/bin/osascript', ['-e', script], { timeout: 8000 })).stdout.trim(); } catch (error) { return `ERROR ${String((error as { stderr?: string }).stderr ?? error).trim()}`; }
};
const quiet = { capture: false } as const;

async function look(page: Page, voice: VoiceOverPlaywright, what: string, picture: string) {
  const front = await ask('tell application "System Events" to get name of every process whose frontmost is true');
  const focus = await ask('tell application "System Events"\nset p to first process whose frontmost is true\nset f to value of attribute "AXFocusedUIElement" of p\nreturn (role of f) & " / " & (description of f) & " / " & (name of f as text)\nend tell');
  const windows = await ask('tell application "System Events"\nset said to ""\nrepeat with p in (every process whose background only is false)\nset said to said & name of p & " " & (count of windows of p) & ", "\nend repeat\nreturn said\nend tell');
  const inPage = await page.evaluate(() => ({ active: document.activeElement?.outerHTML.slice(0, 120), has: document.hasFocus(), keys: (window as unknown as { keys?: string[] }).keys?.join(' '), value: (document.activeElement as HTMLInputElement | null)?.value }));
  await run('/usr/sbin/screencapture', ['-x', join(OUT, `${picture}.png`)]).catch((error: unknown) => { note(`no picture: ${String(error)}`); });
  note(`- **${what}**: front ${front}; focus ${focus}; windows ${windows}; page ${JSON.stringify(inPage).replace(/[<>|]/g, ' ')}; spoken "${await voice.lastSpokenPhrase()}"`);
}
const listen = (page: Page) => page.addInitScript(() => {
  const keys: string[] = (window as unknown as { keys: string[] }).keys = [];
  for (const kind of ['keydown', 'blur', 'focus'] as const) window.addEventListener(kind, (e) => { keys.push(kind === 'keydown' ? (e as KeyboardEvent).key : kind); }, true);
});

// The voice must never start on a person's own computer.
test.skip(process.env.GITHUB_ACTIONS !== 'true' || process.env.READER !== 'voiceover', 'only on a runner of GitHub');

for (const [name, step] of [['next item', 'next'], ['next control', 'control']] as const) {
  test(`probe: a plain page, ${name}`, async ({ page, voiceOver }) => {
    note(`\n## plain page, ${name}`);
    await listen(page);
    await page.goto('about:blank');
    await page.setContent('<label for="test">Test Input</label><input id="test" />');
    await look(page, voiceOver, 'before', `plain-${step}-0`);
    await voiceOver.navigateToWebContent();
    await look(page, voiceOver, 'in the page', `plain-${step}-1`);
    if (step === 'next') await voiceOver.next(); else await voiceOver.perform(voiceOver.keyboardCommands.findNextControl, quiet);
    await look(page, voiceOver, 'on the box', `plain-${step}-2`);
    await voiceOver.type('Abc', step === 'next' ? undefined : quiet);
    await look(page, voiceOver, 'typed', `plain-${step}-3`);
    note(`value: "${await page.locator('#test').inputValue()}"`);
  });
}

test('probe: our page', async ({ page, voiceOver }) => {
  const commands = voiceOver.keyboardCommands;
  note('\n## our page');
  await listen(page);
  await page.goto('/');
  await expect(page.locator('.ph-foot [role=status]')).toContainText('Saved', { timeout: 60000 });
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  await look(page, voiceOver, 'the empty form', 'ours-0');
  await voiceOver.navigateToWebContent();
  await look(page, voiceOver, 'in the page', 'ours-1');
  const box = page.locator('[name=name]');
  for (let i = 0; i < 8 && !(await box.evaluate((el) => el === document.activeElement)); i++) await voiceOver.perform(commands.findNextControl);
  await look(page, voiceOver, 'on the box', 'ours-2');
  const ways: [string, () => Promise<unknown>][] = [
    ['nothing more', async () => undefined],
    ['keyboard to the cursor', () => voiceOver.perform(commands.moveKeyboardFocusToCursor)],
    ['goes into the box', () => voiceOver.interact()],
    ['acts on the box', () => voiceOver.act()],
    ['browser to the front', () => macOSActivateId('org.webkit.Playwright')],
    ['mouse to the cursor and a click', async () => { await voiceOver.perform(commands.moveMouseFocusToCursor); await voiceOver.perform(commands.pressAndReleaseMouse); }],
  ];
  for (const [i, [name, does]] of ways.entries()) {
    try {
      await does();
      await voiceOver.type('a');
    } catch (error) { note(`${name}: ${String(error)}`); }
    await look(page, voiceOver, name, `ours-${i + 3}`);
    note(`value after "${name}": "${await box.inputValue()}"`);
  }
});
