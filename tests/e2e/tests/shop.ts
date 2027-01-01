// What every test starts with: a page, and a pretend shop that belongs to this test alone.
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { test as base, type Page } from '@playwright/test';
import type { Rules, World } from '../server/world.ts';

interface Seen { asked: string[]; pressed: object[]; jobs: ReturnType<World['jobList']>; records: ReturnType<World['recordList']>; opened: number; invitation?: string }
type Act = 'drop' | 'restore' | 'late' | 'change' | 'pause' | 'go' | 'invite';

export class Shop {
  readonly #page: Page;
  constructor(page: Page) { this.#page = page; }
  async #control(data: object): Promise<Seen> { return (await this.#page.context().request.post('/control', { data })).json() as Promise<Seen>; }
  set = (rules: Partial<Rules>) => this.#control({ set: rules });
  act = (act: Act, more: { rev?: number; key?: string } = {}) => this.#control({ act, ...more });
  see = () => this.#control({});

  // ---------- the page ----------
  get save() { return this.#page.getByRole('button', { name: 'Save', exact: true }); }
  /** The answer under the form. Undo has a voice of its own below it. */
  get answer() { return this.#page.locator('.ph-foot').getByRole('status').first(); }
  /** The old screen that this page shows first. On a phone the room under the form has a second one. */
  get old() { return this.#page.locator('.old .crt-glass, .old .crt-flat').filter({ visible: true }).first(); } // the flat one stands in where the browser has no graphics
  field(name: string) { return this.#page.getByRole('textbox', { name, exact: true }); }
  button(name: string | RegExp) { return this.#page.getByRole('button', { name, exact: true }); }
  /** A new customer with the least that the old program asks for. */
  async person(name = 'Sample, Ann') {
    await this.field('Name').fill(name);
    await this.field('Postcode').fill('50010000');
    await this.field('State').fill('PE');
  }
  /** On a large screen the page begins in the room. The windows are on the old desk. */
  async sitDown() {
    await this.button('Sit down').click();
    await this.#page.locator('.desk[data-layout=flat]:not(:has(.room-place:not([data-away])))').waitFor();
  }
  /** A window of the desk, by its name in the menu. */
  async window(name: string) {
    await this.button('Windows').click();
    await this.#page.getByRole('menuitem', { name }).click();
    return this.#page.getByRole('region', { name });
  }
  /** Opens the page and lets the example go by. */
  async afterExample() {
    await this.#page.goto('/');
    await this.answer.filter({ hasText: 'Saved' }).waitFor();
    await this.button('Your turn').click();
  }
}

export const test = base.extend<{ shop: Shop; world: string }>({
  world: async ({}, give) => give(randomUUID()), // eslint-disable-line no-empty-pattern -- playwright reads the names from here
  extraHTTPHeaders: async ({ world }, give) => give({ 'x-world': world }),
  shop: async ({ page }, give) => {
    const broken: string[] = [];
    page.on('pageerror', (error) => broken.push(String(error)));
    // The page has rules about what it may load and run. A broken rule only says so on the console.
    page.on('console', (said) => { if (/content.security.policy/i.test(said.text())) broken.push(said.text()); });
    await give(new Shop(page));
    test.expect(broken, 'errors of the page').toEqual([]);
  },
});
export const { expect } = test;

/** The page as it is shipped today: it knows no address of an old computer. */
export const NO_ADDRESS = `https://localhost:${Number(process.env.PORT ?? 4194) + 1}/`;

/** Is all of it on the screen, without a scroll? */
export const inView = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => {
  const { top, bottom, left, right, height } = el.getBoundingClientRect();
  return height > 0 && top >= 0 && left >= 0 && Math.floor(bottom) <= innerHeight && Math.floor(right) <= innerWidth;
});

/** axe finds nothing. The yellow line lies over the whole page, and the colour of the desk is a layer of its own. Both take no click, but axe cannot
 *  see a colour under them and then says nothing at all about contrast. So they are away while axe looks, and the words of the phone must have been measured. */
export async function clean(page: Page, where: string) {
  await page.evaluate(() => {
    const away = new CSSStyleSheet();
    away.replaceSync('.thread, .desk::before { display: none !important; } .desk[data-layout=flat] { background: var(--desk); }');
    document.adoptedStyleSheets = [away];
  });
  const { violations, passes, incomplete } = await new AxeBuilder({ page }).analyze();
  await page.evaluate(() => { document.adoptedStyleSheets = []; });
  const names = (all: typeof violations) => all.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect.soft(names(violations), where).toEqual([]);
  const measured = [...violations, ...passes].filter((v) => v.id === 'color-contrast').flatMap((v) => v.nodes).length;
  const missed = incomplete.filter((v) => v.id === 'color-contrast').flatMap((v) => v.nodes.map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`));
  if (process.env.AXE) process.stderr.write(`${where}: ${measured} measured, not: ${missed.join(' | ')}\n`);
  expect.soft(measured, `${where}: words whose contrast was measured`).toBeGreaterThan(4);
}
