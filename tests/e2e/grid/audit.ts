import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
import { walk } from './tab.ts';
import { contrast } from './pixels.ts';
import { vocabulary } from './language.ts';
const require = createRequire(import.meta.url);
const axe = createRequire(require.resolve('@axe-core/playwright'))('axe-core') as { source: string };
export function requestedError(message: string, state: string) {
  const code = ({ full: 503, off: 503, old_app: 426, '401': 401, '404': 404, '429': 429 } as Record<string, number>)[state];
  return !!code && message.startsWith('console Failed to load resource: the server responded with a status of ' + code + ' ')
    && /^https:\/\/localhost:\d+\/gate\/door$/.test(message.split(' ').at(-1)!);
}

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

export async function audit(page: Page, lang: string, scale: number, state: string, stats = { stops: 0, desktop: 0 }) {
  const { width, height } = page.viewportSize()!;
  if (width === 844 && height === 390 && !['proof', 'learn'].includes(state)) {
    const before = await page.evaluate(() => scrollY);
    const room = page.locator('.under-room');
    await room.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await room.locator('[data-thing=night]').waitFor();
    await page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), before);
  }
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
      if (main) {
        // Give ResizeObserver and the layout switch a paint before hit testing.
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
      }
      else root.getBoundingClientRect();
      const failures = new Set<string>();
      let desktop = 0;
      if (main && state === 'keyboard_mine') {
        const keys = document.querySelector('[data-old-keyboard]');
        if (!['input', '.old-keys-give', 'button[aria-label]'].every(s => {
          const control = keys?.querySelector(s);
          return control && !control.matches(':disabled') && control.clientWidth && control.clientHeight &&
            control.checkVisibility({ visibilityProperty: true, opacityProperty: true });
        })) failures.add('keyboard missing controls');
      }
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
      if (main && state === 'saved' && [320, 360, 390].includes(innerWidth)) {
        const say = document.querySelector('.answer[data-key=saved] .answer-say');
        const title = say?.querySelector('.answer-title');
        const visible = () => {
          if (!title?.textContent?.trim() || !title.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
          const range = document.createRange();
          range.selectNodeContents(title);
          const lines = [...range.getClientRects()].filter(r => r.width && r.height);
          return lines.length && lines.every(r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
            [r.left + 1, r.right - 1].every(x => title.contains(document.elementFromPoint(x, r.top + r.height / 2))));
        };
        if (!visible()) failures.add('saved words hidden');
        const r = say?.getBoundingClientRect();
        const limit = say?.closest('.ph')?.getBoundingClientRect();
        const mark = say?.querySelector('svg')?.getBoundingClientRect();
        if (!mark?.height || !mark.width || mark.top < 0 || mark.bottom > innerHeight || mark.left < 0 || mark.right > innerWidth)
          failures.add('saved mark outside viewport');
        if (limit && r && (r.top < limit.top || r.bottom > limit.bottom)) failures.add('saved outside form');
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
          if (r.width < 44 || r.height < 44) {
            if (e.closest('.desk[data-layout=flat] .office')) desktop++;
            else failures.add('target ' + name(e) + ' ' + r.width + 'x' + r.height);
          }
        }
      }
      // Read the actual opaque dots, not the accessible copy or the empty
      // space at either end of a canvas. DOS screen frames are pictures.
      function luminance(r: number, g: number, b: number) {
        const linear = (c: number) => c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4;
        return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
      }
      for (const canvas of document.querySelectorAll<HTMLCanvasElement>('.pixel-text canvas')) {
        if (!canvas.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
        const { width, height } = canvas;
        const label = name(canvas);
        // At box_started no letter has arrived yet. A zero-sized bitmap
        // with nonempty source text is a fault, and cannot be read back.
        if (!width || !height) {
          if (canvas.parentElement?.textContent?.trim()) failures.add('empty canvas ' + label);
          continue;
        }
        const pixels = canvas.getContext('2d')?.getImageData(0, 0, width, height).data;
        if (!pixels) { failures.add('empty canvas ' + label); continue; }
        const box = canvas.getBoundingClientRect();
        let left = width, right = 0, top = height, bottom = 0;
        let paper: number | undefined;
        const clips = [];
        let scrollX = false, scrollY = false;
        for (let p = canvas.parentElement; p; p = p.parentElement) {
          const css = getComputedStyle(p);
          // PixelText uses solid paper. A transparent wrapper inherits the backing.
          if (paper === undefined && css.backgroundColor.startsWith('rgb(')) {
            const rgb = css.backgroundColor.match(/\d+/g)!.map(Number);
            paper = luminance(rgb[0]!, rgb[1]!, rgb[2]!);
          }
          if (css.display === 'inline') continue;
          // A scroll port can bring its ink into view. Continue checking the
          // other axis and any permanent clipping of the port itself.
          const x = !scrollX && /hidden|clip/.test(css.overflowX);
          const y = !scrollY && /hidden|clip/.test(css.overflowY);
          if (x || y) clips.push({ x, y, rect: p.getBoundingClientRect(), at: name(p) });
          scrollX ||= /auto|scroll/.test(css.overflowX);
          scrollY ||= /auto|scroll/.test(css.overflowY);
        }
        paper ??= 1;
        let ratio = Infinity;
        for (let i = 3; i < pixels.length; i += 4) {
          if (!pixels[i]) continue;
          const dot = (i - 3) / 4, x = dot % width, y = Math.floor(dot / width);
          left = Math.min(left, x); right = Math.max(right, x + 1);
          top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
          if (pixels[i] === 255) {
            const ink = luminance(pixels[i - 3]!, pixels[i - 2]!, pixels[i - 1]!);
            ratio = Math.min(ratio, (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05));
          }
        }
        if (!right || !box.width || !box.height) { failures.add('empty canvas ' + label); continue; }
        if (ratio < 4.5 || !isFinite(ratio)) failures.add('contrast canvas ' + label);
        const dx = box.width / width, dy = box.height / height;
        for (const { x, y, rect, at } of clips)
          if ((x && (box.left + left * dx < rect.left || box.left + right * dx > rect.right)) ||
              (y && (box.top + top * dy < rect.top || box.top + bottom * dy > rect.bottom)))
            failures.add('clip canvas ' + label + ' in ' + at);
      }
      const active = document.activeElement;
      if (active?.matches('.ph input,.ph textarea,.ph select')) {
        const r = active.getBoundingClientRect();
        const start = visualViewport?.offsetTop ?? 0;
        const end = start + (visualViewport?.height ?? innerHeight);
        const foot = active.closest('.ph')?.querySelector('.ph-foot');
        const sticky = foot && getComputedStyle(foot).position === 'sticky' && foot.getBoundingClientRect();
        if (r.top < start || r.bottom > end || (sticky && r.bottom > sticky.top && r.top < sticky.bottom))
          failures.add('focus covered ' + name(active));
        for (const y of [r.top + 1, r.bottom - 1])
          if (document.elementFromPoint(r.left + r.width / 2, y) !== active) failures.add('focus covered ' + name(active));
      }
      const english = new Set(vocabulary);
      const scan = (e: Element, text: string) => {
        if (lang === 'en' || e.closest('.crt-words,.old-words,.row-value,.bytes,[data-column] b,.given code,.given kbd,.others h3 bdi,.old-keys [lang]')) return;
        if (e.matches('.old-keys kbd') && e.parentElement?.hasAttribute('aria-label')) return;
        if (e.matches('.old-keys button[aria-label]')) {
          const key = e.querySelector('kbd')?.textContent;
          const caption = e.querySelector('[lang]')?.textContent;
          const legend = caption ? key + ' ' + caption : key;
          if (legend && text.startsWith(legend + ', ')) text = text.slice(legend.length + 2);
          else if (caption && text === legend) text = key ?? '';
        }
        if (e.matches('.answer-title,.last span'))
          text = text.replace(/(?<=\S) \(\u2068(?:Saved|The old program said no|Could not tell)\u2069\)$/, '');
        if (e.matches('.wake p,.old-silent,.offer-start')) text = text.replace(/(\p{N})\s*(?:MB|s)\b/gu, '$1');
        for (const w of text.replaceAll('1994 Is Typing', '').match(/\p{L}+/gu) ?? [])
          if (english.has(w.toLowerCase())) failures.add('english? ' + name(e) + ' ' + w);
      };
      for (const e of document.querySelectorAll('[aria-label],[placeholder],[title],[alt]'))
        if (e.checkVisibility()) for (const a of ['aria-label','placeholder','title','alt']) scan(e, e.getAttribute(a) ?? '');
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      // DOM ranges include font leading. Resolve only possible collisions
      // against the bounds of the glyphs on that particular line.
      const ctx = document.createElement('canvas').getContext('2d')!;
      function ink(node: Node, line: DOMRect, single: boolean) {
        const css = getComputedStyle(node.parentElement!);
        let text = node.textContent!;
        if (!single) {
          const r = document.createRange();
          let first = -1, last = -1;
          for (let i = 0; i < text.length; i++) {
            r.setStart(node, i);
            r.setEnd(node, i + 1);
            const b = r.getBoundingClientRect();
            if (b.top < line.top + line.height / 2 && b.bottom > line.top + line.height / 2 &&
                b.right > line.left && b.left < line.right) {
              if (first < 0) first = i;
              last = i;
            }
          }
          if (first >= 0) text = text.slice(first, last + 1);
        }
        ctx.font = css.fontWeight + ' ' + css.fontSize + ' ' + css.fontFamily;
        const m = ctx.measureText(text);
        const height = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
        if (!height) return { top: line.top, bottom: line.bottom, left: line.left, right: line.right, paint: undefined };
        const zoom = line.height / height;
        const baseline = line.top + zoom * m.fontBoundingBoxAscent;
        const font = css.fontStyle + ' ' + ctx.font;
        const direction = css.direction === 'rtl' ? 'rtl' : 'ltr';
        const letterSpacing = css.letterSpacing === 'normal' ? '0px' : css.letterSpacing;
        function paint(x: number, y: number, width: number, height: number) {
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const pen = canvas.getContext('2d')!;
          pen.font = font;
          pen.textAlign = 'left';
          pen.direction = direction;
          pen.letterSpacing = letterSpacing;
          pen.translate(line.left - x, Math.round(baseline) - y);
          pen.scale(zoom, zoom);
          pen.fillText(text, 0, 0);
          return pen.getImageData(0, 0, width, height).data;
        }
        return { paint, top: baseline - zoom * m.actualBoundingBoxAscent, bottom: baseline + zoom * m.actualBoundingBoxDescent,
          left: line.left - zoom * m.actualBoundingBoxLeft, right: line.right + zoom * (m.actualBoundingBoxRight - m.width) };
      }
      // Descenders and accents can share a row of pixels at different x positions.
      // Rasterize both runs over just their intersection and compare alpha masks.
      function collides(a: ReturnType<typeof ink>, b: ReturnType<typeof ink>) {
        const x = Math.floor(Math.max(a.left, b.left)), y = Math.floor(Math.max(a.top, b.top));
        const w = Math.ceil(Math.min(a.right, b.right)) - x, h = Math.ceil(Math.min(a.bottom, b.bottom)) - y;
        if (w <= 0 || h <= 0) return false;
        if (!a.paint || !b.paint) return true;
        const first = a.paint(x, y, w, h), second = b.paint(x, y, w, h);
        for (let i = 3; i < first.length; i += 4) if (first[i] && second[i]) return true;
        return false;
      }
      const boxes: { ink: () => ReturnType<typeof ink>; e: Element; left: number; top: number; right: number; bottom: number }[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const e = n.parentElement!;
        if (!n.textContent?.trim() || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest('.sr,.sr-only,script,style')) continue;
        if (getComputedStyle(e).color === 'rgba(0, 0, 0, 0)' || getComputedStyle(e).clipPath === 'inset(50%)') continue;
        if (e.closest('thead') && getComputedStyle(e.closest('thead')!).clipPath === 'inset(50%)') continue;
        if (e.matches('.crt-words') && e.closest('.crt:not([data-letters=none])')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        scan(e, n.textContent);
        const rects = range.getClientRects();
        const node = n;
        for (const rect of rects) {
          let measured: ReturnType<typeof ink> | undefined;
          const glyphs = () => measured ??= ink(node, rect, rects.length === 1);
          let { left, top, right, bottom } = rect;
          for (let p: Element | null = e; p; p = p.parentElement) {
            const s = getComputedStyle(p);
            if (s.display === 'inline' || s.overflow === 'visible') continue;
            const b = p.getBoundingClientRect();
            if (/hidden|clip/.test(s.overflowX) && ((left < b.left && glyphs().left < b.left) || (right > b.right && glyphs().right > b.right)) ||
                /hidden|clip/.test(s.overflowY) && ((top < b.top && glyphs().top < b.top) || (bottom > b.bottom && glyphs().bottom > b.bottom)))
              failures.add('clip ' + name(e) + ' in ' + name(p));
            if (s.overflowX !== 'visible') { left = Math.max(left, b.left); right = Math.min(right, b.right); }
            if (s.overflowY !== 'visible') { top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
          }
          if (right <= left || bottom <= top) continue;
          for (const b of boxes) if (left < b.right && right > b.left && top < b.bottom && bottom > b.top &&
            glyphs().left < b.ink().right && glyphs().right > b.ink().left &&
            glyphs().top < b.ink().bottom && glyphs().bottom > b.ink().top && collides(glyphs(), b.ink()))
            if (e.closest(".ph-foot") === b.e.closest(".ph-foot") || getComputedStyle(document.querySelector(".ph-foot")!).position !== "sticky") failures.add('overlap ' + name(e) + ' / ' + name(b.e));
          boxes.push({ ink: glyphs, e, left, top, right, bottom });
        }
      }
      const result = await (window as unknown as { axe: Axe }).axe.run({ iframes: false, resultTypes: ['violations'] });
      for (const v of result.violations) if (['serious','critical'].includes(v.impact))
        for (const n of v.nodes) failures.add('axe ' + v.impact + ' ' + v.id + ' ' + n.target.join(' '));
      return { failures: [...failures], desktop };
    }, { scale, state, lang, vocabulary: await vocabulary(lang), main });
    stats.desktop += found.desktop;
    faults.push(...found.failures.map(f => main ? f : frame.url().split('/').pop() + ' ' + f));
  }
  if (state === 'saved' && [320, 360, 390].includes(width) && !faults.some(f => f.startsWith('saved '))) {
    const title = page.locator('.answer[data-key=saved] .answer-title');
    if (await contrast(title) <= 1) faults.push('saved words invisible');
  }
  const tour = await walk(page);
  stats.stops = tour.stops;
  faults.push(...tour.faults);
  return faults;
}
