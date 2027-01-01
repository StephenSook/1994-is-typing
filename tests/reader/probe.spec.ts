// A question to the runner, not a test that stays: where do the keys go that VoiceOver's driver types?
import { execFile } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { macOSActivateId, MacOSKeyCodes } from '@guidepup/guidepup';
import { voiceOverTest as test, type VoiceOverPlaywright } from '@guidepup/playwright';
import { expect, type Page } from '@playwright/test';

const OUT = join(import.meta.dirname, 'out');
const run = promisify(execFile);
const note = (words: string) => { mkdirSync(OUT, { recursive: true }); appendFileSync(join(OUT, 'spoken-zz-probe.md'), `${words}\n`); };
const ask = async (script: string) => {
  try { return (await run('/usr/bin/osascript', ['-e', script], { timeout: 8000 })).stdout.trim(); } catch (error) { return `ERROR ${String((error as { stderr?: string }).stderr ?? error).trim()}`; }
};
const pause = (ms: number) => new Promise<void>((go) => { setTimeout(go, ms); });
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

/** The keys that the computer believes to be held down: 0 is none, 262144 control, 524288 option, 1048576 command. */
const held = async () => {
  try { return (await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', 'ObjC.import("CoreGraphics"); [$.CGEventSourceFlagsState(0), $.CGEventSourceFlagsState(1)].join(" ")'], { timeout: 8000 })).stdout.trim(); } catch (error) { return String(error); }
};

test('probe: what comes before the letters', async ({ page, voiceOver }) => {
  const commands = voiceOver.keyboardCommands;
  note('\n## which command takes the letters away');
  await listen(page);
  await page.goto('/');
  await expect(page.locator('.ph-foot [role=status]')).toContainText('Saved', { timeout: 60000 });
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  await voiceOver.navigateToWebContent();
  const box = page.locator('[name=name]');
  for (let i = 0; i < 8 && !(await box.evaluate((el) => el === document.activeElement)); i++) await voiceOver.perform(commands.findNextControl, quiet);
  await look(page, voiceOver, 'on the box', 'ours-0');
  const where = () => voiceOver.perform(commands.describeItemWithKeyboardFocus, quiet);
  const tries: [string, () => Promise<unknown>][] = [
    ['nothing', async () => undefined],
    ['VO-F4', where],
    ['nothing, after the one before', async () => undefined],
    ['VO-Command-F4 alone', () => voiceOver.perform(commands.moveKeyboardFocusToCursor, quiet)],
    ['VO-F3', () => voiceOver.perform(commands.describeItem, quiet)],
    ['VO-F4, then Control', async () => { await where(); await pause(700); await voiceOver.perform({ keyCode: MacOSKeyCodes.Control }, quiet); }],
    ['VO-F4, then VO-Command-F4', async () => { await where(); await pause(700); await voiceOver.perform(commands.moveKeyboardFocusToCursor, quiet); }],
    ['VO-F4, then the browser to the front', async () => { await where(); await pause(700); await macOSActivateId('org.webkit.Playwright'); }],
    ['VO-F4, then 6 seconds', async () => { await where(); await pause(6000); }],
  ];
  for (const [i, [name, does]] of tries.entries()) {
    await box.fill('');
    let flags = '';
    try {
      await does();
      await pause(700);
      flags = await held();
      await voiceOver.type('Ann', quiet);
      await pause(700);
    } catch (error) { note(`${name}: ${String(error)}`); }
    note(`- **${name}**: held before the letters ${flags}, after ${await held()}; value "${await box.inputValue()}"; spoken "${await voiceOver.lastSpokenPhrase()}"`);
    await look(page, voiceOver, name, `ours-${i + 1}`);
  }
});
