// A real browser that has animations, and the React of the built page, which asks for none (apps/web/less-react.ts). Nothing that was typed may go.
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { lessReact } from '../../../apps/web/less-react.ts';

const web = join(import.meta.dirname, '../../../apps/web');
const PAGE = `
import { createElement as h, createRef, Fragment, startTransition, useEffect, useState, ViewTransition } from 'react';
import { createRoot } from 'react-dom/client';
globalThis.errors = [];
const part = createRef();
function Page() {
  const [step, setStep] = useState(0);
  const [own, setOwn] = useState('');
  useEffect(() => { globalThis.go = (to) => startTransition(() => setStep(to)); globalThis.part = part; }, []);
  return h('form', null, h('input', { name: 'free' }), h('input', { name: 'own', value: own, onChange: (e) => setOwn(e.target.value) }),
    step > 0 && h(ViewTransition, null, h('p', { key: step }, 'step ' + step)),
    step > 1 && h(Fragment, { ref: part }, h('b', null, 'one'), step > 2 && h('b', null, 'two')));
}
const fail = (error) => { errors.push(String(error)); };
createRoot(document.getElementById('root'), { onUncaughtError: fail, onCaughtError: fail, onRecoverableError: fail }).render(h(Page));
`;

/** Built by Vite, as our pages are. */
async function built(less: boolean): Promise<string> {
  // The one of the page. This package has none of its own.
  const { build } = await import('../../../apps/web/node_modules/vite/dist/node/index.js');
  const out = await build({
    configFile: false, root: web, logLevel: 'silent', mode: 'production', define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, lib: { entry: join(web, 'new-parts.js'), formats: ['iife'], name: 'page' } },
    plugins: [
      { name: 'page', enforce: 'pre', resolveId: (id) => (id.endsWith('new-parts.js') ? join(web, 'new-parts.js') : null), load: (id) => (id.endsWith('new-parts.js') ? PAGE : null) },
      { name: 'less', enforce: 'pre', transform: { filter: { id: /react-dom-client\.production\.js$/ }, handler: (code) => (less ? { code: lessReact(code), map: null } : null) } },
    ],
  });
  return (out as { output: { code: string }[] }[])[0]!.output[0]!.code;
}

for (const less of [false, true]) test(`something is typed, and then an animation and a fragment with a ref come: nothing is lost (${less ? 'the React of our page' : 'the whole React'})`, async ({ page }) => {
  await page.setContent('<!doctype html><div id="root"></div>');
  await page.evaluate(() => {
    const own = document.startViewTransition?.bind(document);
    Object.assign(globalThis, { asked: 0 });
    if (own) document.startViewTransition = ((change: () => void) => { (globalThis as unknown as { asked: number }).asked++; return own(change); }) as typeof own;
  });
  await page.addScriptTag({ content: await built(less) });
  const [free, own] = [page.locator('[name=free]'), page.locator('[name=own]')];
  await free.fill('Ann');
  await own.fill('2 Way');
  for (const step of [1, 2, 3, 1, 0, 3]) {
    await page.evaluate((to) => (globalThis as unknown as { go: (to: number) => void }).go(to), step);
    await expect(page.locator('p')).toHaveText(step ? [`step ${step}`] : []);
    expect([await free.inputValue(), await own.inputValue()]).toEqual(['Ann', '2 Way']);
  }
  await expect(page.locator('b')).toHaveText(['one', 'two']);
  await expect(own).toBeFocused();
  await page.keyboard.type('!');
  await expect(own).toHaveValue('2 Way!');
  const { errors, asked, part, can } = await page.evaluate(() => { const all = globalThis as unknown as { errors: string[]; asked: number; part: { current: unknown } }; return { errors: all.errors, asked: all.asked, part: !!all.part.current, can: 'startViewTransition' in document }; });
  expect({ errors, part }).toEqual({ errors: [], part: true });
  expect(asked > 0).toBe(can && !less);
});
