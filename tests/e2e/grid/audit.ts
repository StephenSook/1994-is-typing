import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
import { en } from '../../../apps/web/src/words/en.ts';
import { en as learner } from '../../../apps/web/src/learn/words/en.ts';

const require = createRequire(import.meta.url);
const axe = createRequire(require.resolve('@axe-core/playwright'))('axe-core') as { source: string };
const vocabulary = [...new Set(JSON.stringify([...Object.values(en), ...Object.values(learner)])
  .toLowerCase().match(/[a-z]+/g))];

export function listen(page: Page) {
  const errors: string[] = [];
  page.on('console', m => {
    if (m.type() === 'error') errors.push('console ' + m.text() + ' ' + m.location().url.split('?')[0]);
  });
  page.on('pageerror', e => errors.push('exception ' + e.message));
  return errors;
}

export async function openProof(page: Page) {
  await page.goto('/proof/');
  await page.locator('#h-limits').waitFor();
  await page.evaluate(() => {
    document.querySelectorAll('details').forEach(d => d.open = true);
    document.querySelectorAll('iframe').forEach(f => f.loading = 'eager');
  });
  await page.waitForFunction(() => [...document.querySelectorAll('iframe')].every(f =>
    f.contentDocument?.URL.endsWith('.html') && f.contentDocument.readyState === 'complete'));
  await page.waitForLoadState('networkidle');
}

type Axe = { run: (options: object) => Promise<{ violations: {
  impact: string; id: string; nodes: { target: string[] }[];
}[] }> };

export async function audit(page: Page, lang: string, scale: number, state: string) {
  const faults: string[] = [];
  for (const frame of page.frames()) {
    const main = frame === page.mainFrame();
    if (!main && !(await (await frame.frameElement()).isVisible())) continue;
    if (!await frame.evaluate(() => 'axe' in window)) await frame.evaluate(axe.source);
    const found = await frame.evaluate(async ({ scale, state, lang, vocabulary, main }) => {
      const root = document.documentElement;
      root.style.fontSize = scale === 200 ? '200%' : '';
      dispatchEvent(new Event('resize'));
      await document.fonts.ready;
      // Chromium suspends animation frames in offscreen proof tools.
      if (main) await new Promise(requestAnimationFrame);
      else root.getBoundingClientRect();
      const failures = new Set<string>();
      const name = (e: Element): string => !e.id && !e.classList.length && e.parentElement ? name(e.parentElement) + ">" + e.localName : e.id ? '#' + e.id : e.localName + [...e.classList].map(c => '.' + c).join('');
      const dir = ['ar', 'fa', 'he'].includes(lang) ? 'rtl' : 'ltr';
      if (main && root.lang !== lang) failures.add('language ' + root.lang);
      for (const el of document.querySelectorAll('html,.ph,.old,.crt')) {
        const old = el.matches('.old,.crt');
        if (getComputedStyle(el).direction !== (old ? 'ltr' : dir)) failures.add('direction ' + name(el));
        if (old) for (let p: Element | null = el; p; p = p.parentElement) {
          if (new DOMMatrix(getComputedStyle(p).transform).a < 0) failures.add('mirror ' + name(p));
        }
      }
      if (main && state === 'saved' && innerWidth === 390) {
        const r = document.querySelector('.answer[data-key=saved] .answer-say')?.getBoundingClientRect();
        if (!r || !r.height || scrollY || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth)
          failures.add('saved outside viewport');
      }
      for (const e of document.querySelectorAll('html,body,body *')) {
        if (!e.clientWidth) continue;
        const css = getComputedStyle(e);
        if ((e === root || /auto|scroll/.test(css.overflowX)) && e.scrollWidth > e.clientWidth)
          failures.add('scroll ' + name(e) + ' +' + (e.scrollWidth - e.clientWidth));
        if (e.matches('button,[role=button],input[type=submit],input[type=button]') && e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
          const r = e.getBoundingClientRect();
          if (r.width < 44 || r.height < 44) failures.add('target ' + name(e) + ' ' + r.width + 'x' + r.height);
        }
      }
      const english = new Set(vocabulary);
      const scan = (e: Element, text: string) => {
        if (lang === 'en' || e.closest('.crt,.old-words,.row-value,.bytes,[data-column] b')) return;
        for (const w of text.replaceAll('1994 Is Typing', '').match(/\p{L}+/gu) ?? [])
          if (english.has(w.toLowerCase())) failures.add('english? ' + name(e) + ' ' + w);
      };
      for (const e of document.querySelectorAll('[aria-label],[placeholder],[title],[alt]'))
        if (e.checkVisibility()) for (const a of ['aria-label','placeholder','title','alt']) scan(e, e.getAttribute(a) ?? '');
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const boxes: { e: Element; left: number; top: number; right: number; bottom: number }[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const e = n.parentElement!;
        if (!n.textContent?.trim() || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest('.sr,.sr-only,script,style')) continue;
        if (getComputedStyle(e).color === 'rgba(0, 0, 0, 0)' || getComputedStyle(e).clipPath === 'inset(50%)') continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        scan(e, n.textContent);
        for (const rect of range.getClientRects()) {
          let { left, top, right, bottom } = rect;
          for (let p: Element | null = e; p; p = p.parentElement) {
            const s = getComputedStyle(p);
            if (s.display === 'inline' || s.overflow === 'visible') continue;
            const b = p.getBoundingClientRect();
            if (/hidden|clip/.test(s.overflowX) && (left < b.left || right > b.right) ||
                /hidden|clip/.test(s.overflowY) && (top < b.top || bottom > b.bottom))
              failures.add('clip ' + name(e) + ' in ' + name(p));
            if (s.overflowX !== 'visible') { left = Math.max(left, b.left); right = Math.min(right, b.right); }
            if (s.overflowY !== 'visible') { top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
          }
          if (right <= left || bottom <= top) continue;
          for (const b of boxes) if (left < b.right && right > b.left && top < b.bottom && bottom > b.top)
            if (e.closest(".ph-foot") === b.e.closest(".ph-foot") || getComputedStyle(document.querySelector(".ph-foot")!).position !== "sticky") failures.add('overlap ' + name(e) + ' / ' + name(b.e));
          boxes.push({ e, left, top, right, bottom });
        }
      }
      const result = await (window as unknown as { axe: Axe }).axe.run({ iframes: false, resultTypes: ['violations'] });
      for (const v of result.violations) if (['serious','critical'].includes(v.impact))
        for (const n of v.nodes) failures.add('axe ' + v.impact + ' ' + v.id + ' ' + n.target.join(' '));
      return [...failures];
    }, { scale, state, lang, vocabulary, main });
    faults.push(...found.map(f => main ? f : frame.url().split('/').pop() + ' ' + f));
  }
  return faults;
}
