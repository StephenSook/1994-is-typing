// A person who cannot see the page fills in the form, saves once and reads the page of the proof. The old computer is the stand-in
// server of tests/e2e, so this proves what is spoken, not that a real program saved anything.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { voiceOver } from '@guidepup/guidepup';
import { voiceOverTest } from '@guidepup/playwright';
import { expect, test as plainTest, type Page } from '@playwright/test';
import { standIn, type Reader } from './reader.ts';
import { headings, holds, missing, nameless, plain, savedAfter, SHOP_PAGE, states, went, type Given, type Heard } from './rules.ts';
import { write } from './spoken.ts';
import { voiceOverReader } from './voiceover.ts';

const real = process.env.READER === 'voiceover';
/** The voice needs time after each command. The stand-in answers at once. */
const PATIENCE = real ? 4000 : 400;
const SETTLE = real ? 700 : 150;
const pause = (ms: number) => new Promise<void>((go) => { setTimeout(go, ms); });

class Visit {
  readonly given: Given[] = [];
  readonly steps: Heard[] = [];
  readonly faults: string[] = [];
  readonly start = Date.now();
  readonly page: Page;
  readonly reader: Reader;
  constructor(page: Page, reader: Reader) { this.page = page; this.reader = reader; }

  /** The one place that speaks about the entry. With none or two of them every question to it fails. */
  get answer() { return this.page.locator(SPEAKS); }
  /** The save in a shop, in its exact words. A save that only the browser has also begins with "Saved". */
  async saved() {
    await expect(this.answer).toHaveText(SHOP_PAGE, { timeout: 60000 });
  }
  get heard() { return this.reader.heard; }
  since = (at: number) => this.heard.filter((one) => one.at >= at);
  async rules(set: object) { return (await this.page.context().request.post('/control', { data: { set } })).json() as Promise<{ jobs: { state: string }[] }>; }

  /** What was spoken in the last step. */
  last: string[] = [];
  /** One step of the person, and everything that is spoken until it is quiet again. */
  async step(what: string, does: () => Promise<void>): Promise<string[]> {
    const from = this.heard.length;
    this.steps.push({ at: Date.now(), words: what });
    await does();
    const end = Date.now() + PATIENCE;
    while (this.heard.length === from && Date.now() < end) await pause(50);
    await this.quiet(SETTLE);
    return this.last = this.heard.slice(from).map(({ words }) => words);
  }
  /** Waits until nothing new was spoken for this long. */
  async quiet(ms: number) {
    for (let count = -1; count !== this.heard.length;) { count = this.heard.length; await pause(ms); }
  }
  /**
   * Goes on until the words are spoken, over this many places at most. VoiceOver sometimes says "Last form element" or "Last heading" in the middle and
   * stays where it is, and the next try goes on. That is no new place, so it is not counted, but it may not happen more often than there are places.
   */
  async until(words: string, how: 'nextHeading' | 'nextControl', most: number) {
    const spoken: string[] = [];
    for (let places = 0, stays = 0; places < most && stays <= most;) {
      const now = await this.step(how === 'nextHeading' ? 'next heading' : 'next control', this.reader[how]);
      if (now.some((one) => holds(one, words))) return;
      spoken.push(...now);
      if (now.some((one) => plain(one).startsWith('Last '))) stays++; else places++;
    }
    throw Error(`"${words}" was not spoken in ${most} places, but: ${spoken.join(' / ') || 'nothing'}`);
  }
  /**
   * Opens the page and comes to the empty form. The example stays as long as somebody may be listening to it, and then "Your turn" ends it.
   * An older page took it away by itself after six seconds, before the voice was in the page. Then the form is empty already.
   */
  async arrive() {
    await this.page.goto('/');
    await this.saved();
    await this.quiet(SETTLE * 2);
    expect(this.reader.beats(), 'somebody listens').toBeGreaterThan(0);
    await this.step('goes into the page', this.reader.begin);
    await this.until('New customer', 'nextHeading', 6);
    if (await this.page.getByRole('button', { name: 'Your turn', exact: true }).isVisible()) {
      await this.until('Your turn', 'nextControl', 6);
      const spoken = await this.step('presses it', this.reader.act);
      // The button is gone, so the page must bring the person to the head of the empty form.
      if (!spoken.some((one) => holds(one, 'New customer'))) this.faults.push(`after "Your turn" the head of the form was not spoken, but: ${spoken.join(' / ') || 'nothing'}`);
    }
    await expect(this.page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  }
  /**
   * A box that did not say its name when the keyboard came gets a second chance: the person asks for it. After such a question VoiceOver keeps the
   * keys that are typed for itself, and no letter comes to the page, until the keyboard is brought back to the box.
   */
  async named(label: string, spoken: string[]): Promise<string[]> {
    if (nameless(label, spoken).length) {
      spoken.push(...await this.step('asks where the keyboard is', this.reader.where));
      await this.step('brings the keyboard back', this.reader.keyboardHere);
    }
    return nameless(label, spoken);
  }
  /** Comes to the first box by the voice alone. A button that was pressed before can also leave the keys with VoiceOver. */
  async firstBox() {
    await this.until('Name', 'nextControl', 4);
    const spoken = this.last;
    await this.step('brings the keyboard here', this.reader.keyboardHere);
    this.last = spoken;
    await expect(this.page.locator('[name=name]')).toBeFocused();
  }
  /** Fills in the short form with real keys, and says what each box is called. The last Enter saves. */
  async fill(name: string, last: () => Promise<unknown>) {
    const words = { name, address: '1 Way', postcode: '50010000', state: 'PE' };
    const keys = Object.keys(words) as (keyof typeof words)[];
    let spoken = this.last;
    for (const key of keys) {
      const box = this.page.locator(`[name=${key}]`);
      await expect(box).toBeFocused();
      this.faults.push(...await this.named(plain((await this.page.locator(`[data-field=${key}] .row-label`).textContent())!), spoken));
      await this.step(`types "${words[key]}"`, () => this.reader.type(words[key]));
      await expect(box).toHaveValue(words[key]);
      if (key === keys.at(-1)) break;
      spoken = await this.step('Enter', this.reader.enter);
    }
    // Slow enough that a voice can say one state before the next one comes.
    await this.rules({ letter: 150 });
    await last();
    this.steps.push({ at: Date.now(), words: 'Enter, which saves' });
    const from = Date.now();
    await this.reader.enter();
    return from;
  }
  answers = (from: number) => this.given.filter(({ at }) => at >= from);
}

/** What each test starts with: a shop of its own, a voice, and a page that writes down each state it gives. */
const parts = {
  extraHTTPHeaders: async ({}, give: (headers: Record<string, string>) => Promise<void>) => give({ 'x-world': randomUUID() }), // eslint-disable-line no-empty-pattern -- playwright reads the names from here
};
interface Spoken { words: string; places: number }
/** The place is under the form, or it is the first one in the phone and always there. An undo has a place of its own. */
const SPEAKS = '.ph [role=status]:not(.undo-say)';
/** In the page: the state that the phone speaks about, without the line under it, and how many places speak. Nothing when no entry was sent. */
function spoken(speaks: string): Spoken {
  if (!document.querySelector('.ph-foot :is(.answer, .answer-title)')) return { words: '', places: 1 };
  const all = [...document.querySelectorAll(speaks)];
  return { words: (all[0]?.querySelector('.answer-title')?.textContent ?? all[0]?.textContent ?? '').split('. ')[0]!, places: all.length };
}
/** In the page: gives each change of it. */
function listens(read: typeof spoken, speaks: string) {
  let before: string | undefined;
  new MutationObserver(() => {
    const now = read(speaks);
    if (JSON.stringify(now) === before) return;
    before = JSON.stringify(now);
    (window as unknown as { pageGives: (at: number, now: Spoken) => void }).pageGives(Date.now(), now);
  }).observe(document, { subtree: true, childList: true, characterData: true });
}
type Give = (visit: Visit) => Promise<void>;
async function visiting(page: Page, reader: Reader, title: string, give: Give) {
  const visit = new Visit(page, reader);
  let stopped: string | undefined;
  // The voice listens from before this line, so all that can go wrong from here on must also stop it.
  try {
    await page.exposeFunction('pageGives', (at: number, { words, places }: Spoken) => {
      if (places === 1) visit.given.push({ at, words: plain(words) });
      else visit.faults.push(`the phone has ${places} places that speak about the entry`);
    });
    await page.addInitScript(`(${listens})(${spoken}, ${JSON.stringify(SPEAKS)})`);
    await visit.rules({ letter: 40 });
    await give(visit);
    // What goes wrong in the test itself does not come through here. Playwright keeps it.
    stopped = plainTest.info().errors[0]?.message;
  } catch (error) {
    stopped = String((error as Error).message);
    throw error;
  } finally {
    reader.stop();
    write({ name: title, voice: reader.voice, browser: page.context().browser()?.version() ?? '', start: visit.start, given: visit.given, heard: visit.heard, steps: visit.steps, faults: visit.faults, stopped: stripVTControlCharacters(stopped ?? '').split('\n')[0]! });
  }
}
const spokenTest = voiceOverTest.extend<{ visit: Visit }>({ ...parts, visit: async ({ page, voiceOver: voice }, give, { title }) => visiting(page, voiceOverReader(voice), title, give) });
const rehearsal = plainTest.extend<{ visit: Visit }>({ ...parts, visit: async ({ page }, give, { title }) => visiting(page, await standIn(page), title, give) });
const test = (real ? spokenTest : rehearsal) as typeof rehearsal;

test.beforeAll(() => { if (real) expect(voiceOver.detect(), 'this computer has VoiceOver').toBe(true); });

// Not with the voice: what goes wrong here is the preparing, and by then the voice already listens.
plainTest('a visit that cannot start still stops the voice', async ({ page }) => {
  let stopped = 0;
  const reader = { voice: 'stand-in', heard: [], beats: () => 0, stop: () => { stopped++; } } as unknown as Reader;
  page.context().request.post = () => Promise.reject(Error('no answer'));
  await expect(visiting(page, reader, 'a visit that cannot start', () => Promise.resolve())).rejects.toThrow('no answer');
  expect(stopped).toBe(1);
});

plainTest('a walk that stops says what was heard instead, and its log does not call it good', async ({ page }) => {
  const heard: Heard[] = [];
  const reader = { voice: 'stand-in', heard, beats: () => 0, stop: () => undefined, nextControl: async () => { heard.push({ at: Date.now(), words: heard.length ? 'Name edit text' : 'Use an example button' }); } } as unknown as Reader;
  const walk = visiting(page, reader, 'a walk that stops', (visit) => visit.until('Your turn', 'nextControl', 2));
  await expect(walk).rejects.toThrow('"Your turn" was not spoken in 2 places, but: Use an example button / Name edit text');
  const log = readFileSync(join(import.meta.dirname, 'out', 'rehearsal-a-walk-that-stops.md'), 'utf8');
  expect(log).toContain('It stopped before its end: "Your turn" was not spoken in 2 places');
  expect(log).not.toContain('No fault found');
});

plainTest('a voice that stays where it is takes no place away, and is not asked for ever', async ({ page }) => {
  const walk = (says: string[]) => {
    const heard: Heard[] = [];
    const reader = { voice: 'stand-in', heard, beats: () => 0, stop: () => undefined, nextControl: async () => { heard.push({ at: Date.now(), words: says[heard.length % says.length]! }); } } as unknown as Reader;
    return new Visit(page, reader).until('Save', 'nextControl', 2).then(() => heard.length, (error: Error) => `${heard.length} ${error.message.split(",")[0]}`);
  };
  expect(await walk(['More button', 'Last form element More button', 'Save button'])).toBe(3);
  expect(await walk(['Last form element More button'])).toBe('3 "Save" was not spoken in 2 places');
});

plainTest('the one place that speaks is found under the form and at its head, and none or two are a fault', async ({ page }) => {
  const line = "Found in the shop's file. 1 new row. 23 old rows the same.";
  const seen = (speaks = '') => `<footer class="ph-foot"><div class="answer"><div ${speaks}><p class="answer-title">Saved</p><p class="answer-line">${line}</p></div><p class="undo-say" role="status"></p></div></footer>`;
  const head = `<div role="status"><p>Saved. ${line}</p></div>`;
  for (const [form, places] of [[seen('role="status"'), 1], [head + seen(), 1], [seen(), 0], [head + seen('role="status"'), 2]] as const) {
    await page.setContent(`<form class="ph">${form}</form>`);
    expect(await page.evaluate(`(${spoken})(${JSON.stringify(SPEAKS)})`), form).toEqual({ words: places ? 'Saved' : '', places });
    const answer = expect(page.locator(SPEAKS)).toHaveText(SHOP_PAGE, { timeout: 200 });
    await (places === 1 ? answer : expect(answer).rejects.toThrow());
  }
});

test('one save', async ({ visit }) => {
  await visit.arrive();
  await visit.firstBox();
  const from = await visit.fill('Sample, Ann', () => visit.rules({ hold: true }));
  await expect(visit.answer).toContainText('Checking the file', { timeout: 60000 });
  // The check has the file, and nobody lets it answer. For six seconds there is no receipt, so nobody may say Saved.
  const beats = visit.reader.beats();
  await pause(real ? 6000 : 1800);
  const { jobs } = await visit.rules({});
  expect(jobs.at(-1)?.state).toBe('checking');
  expect(visit.reader.beats(), 'somebody listened all the time').toBeGreaterThan(beats);
  const receipt = Date.now();
  await visit.rules({ hold: false });
  await visit.saved();
  await pause(real ? 6000 : 1800);
  const end = Date.now();
  visit.faults.push(...went(['1994 is typing', 'Checking the file', 'Saved'], visit.answers(from)), ...states(visit.answers(from), visit.since(from), end), ...savedAfter(receipt, visit.since(from)));
  expect(visit.faults).toEqual([]);
});

test('every box has a name', async ({ visit }) => {
  await visit.arrive();
  // Where the button is and what it is called is the business of the other tests.
  await visit.page.getByRole('button', { name: 'More', exact: true }).click();
  const boxes = await visit.page.locator('.ph-rows input, .ph-rows select').evaluateAll((all) => all.map((el) => ({
    key: el.getAttribute('name')!, choice: el.matches('[type=radio]') ? el.parentElement!.textContent! : undefined, label: el.closest('.row')!.querySelector('.row-label')!.textContent!,
  })));
  expect(boxes.length).toBeGreaterThan(8);
  let spoken = await visit.step('goes to the first box', () => visit.page.locator('.ph-rows input').first().focus());
  for (const [i, { key, choice, label }] of boxes.entries()) {
    expect(await visit.page.evaluate(() => document.activeElement?.getAttribute('name'))).toBe(key);
    visit.faults.push(...await visit.named(plain(choice ?? label), spoken));
    // A choice such as "Yes" says nothing without the question.
    if (choice !== undefined && !spoken.some((words) => holds(words, label))) visit.faults.push(`${plain(choice)}: spoken without its question "${plain(label)}"`);
    if (i < boxes.length - 1) spoken = await visit.step('Enter', visit.reader.enter);
  }
  expect(visit.faults).toEqual([]);
});

test('the form says what is missing and where', async ({ visit }) => {
  await visit.arrive();
  await visit.until('Save', 'nextControl', 8);
  const from = Date.now();
  await visit.step('presses it', visit.reader.act);
  await expect(visit.page.locator('[name=name]')).toBeFocused();
  // VoiceOver reads the line under a box after a pause.
  await pause(real ? 8000 : 500);
  const spoken = visit.since(from);
  visit.faults.push(...nameless('Name', spoken.map(({ words }) => words)), ...missing(['Fill in Name'], spoken));
  expect(visit.faults).toEqual([]);
});

test('a no of the old program is spoken with its reason', async ({ visit }) => {
  await visit.arrive();
  await visit.firstBox();
  const from = await visit.fill('Sample, Bob', () => visit.rules({ end: 'refused' }));
  await expect(visit.answer).toContainText('The old program said no', { timeout: 60000 });
  await pause(real ? 10000 : 1800);
  const spoken = visit.since(from);
  // The reason is in the words of the old program, which is Portuguese.
  visit.faults.push(...went(['1994 is typing', 'The old program said no'], visit.answers(from)), ...states(visit.answers(from), spoken, Date.now()), ...missing(['CODIGO JA CADASTRADO'], spoken));
  if (spoken.some(({ words }) => holds(words, 'Saved'))) visit.faults.push('"Saved" was spoken for an entry that the old program refused');
  expect(visit.faults).toEqual([]);
});

test('the page of the proof', async ({ visit }) => {
  await visit.page.goto('/proof/');
  await visit.step('goes into the page', visit.reader.begin);
  const wanted = await visit.page.locator('h1, h2, h3').evaluateAll((all) => all.filter((el) => el.checkVisibility()).map((el) => ({ level: Number(el.tagName[1]), words: el.textContent! })));
  expect(wanted.length).toBeGreaterThan(5);
  // The voice may already stand on the first one, so there is one place more than there are headings.
  await visit.until(wanted.at(-1)!.words, 'nextHeading', wanted.length + 1);
  visit.faults.push(...headings(wanted.map(({ level, words }) => ({ level, words: plain(words) })), visit.heard));
  expect(visit.faults).toEqual([]);
});
