import type { Page } from '@playwright/test';
import { labels } from './language.ts';

// Send native Tab, including through the proof tools. Start before the first
// stop even if a window took focus. Restore scroll positions for the next size.
export async function walk(page: Page, state: string) {
  const choices = state === 'unsure' || state === 'conflict'
    ? (await labels(await page.evaluate(() => document.documentElement.lang || 'en')))[state === 'unsure' ? 'unsureChoices' : 'conflictChoices']
    : [];
  const actions = await Promise.all(choices.map(async name => ({ name, buttons:
    await page.locator('.answer-pair').getByRole('button', { name, exact: true }).elementHandles() })));
  const tour = await page.evaluateHandle(({ state, actions }) => {
    const required: string[] = [];
    const open: HTMLElement[] = [];
    if (state !== 'learn' && state !== 'proof') {
      const form = ['input[name=name]', 'input[name=address]', 'input[name=postcode]', 'input[name=state]',
        '.ph-more', 'input[name=phone]', '.ph-main'];
      const next = ['.answer .ph-second'];
      // During typing there is no action in the answer. The controls for
      // the computer are still keyboard stops in each layout.
      const computer = [document.querySelector('.desk:is([data-layout=room],[data-layout=stack])') ? '[data-tape=sit]' : '.bar-sound'];
      const plans: Record<string, string[]> = {
        idle: form, waiting: next, checking: next, refreshing: next, keyboard_taken: next, line_paused: next,
        stop_asked: next, stopped: next, starting: next, typing: computer,
        box_started: computer, box_matched: computer, box_changed: computer, box_failed: computer,
        saved: ['.checks-open', '.checks-how', '.answer .ph-main'],
        refused: ['.answer .ph-main'], unsure: [], conflict: [],
        keyboard_mine: [...next, '.old-keys input', '.old-keys-give', '.old-keys button[aria-label]'],
        undone: ['.answer .ph-main'], dropped: ['.answer .ph-main'], set_aside: ['.answer .ph-main'],
      };
      // Door, power cut and wake fixtures start with an editable form.
      required.push(...(plans[state] ?? form));
    }
    if (state === 'learn') required.push('.state button');
    if (state === 'proof') required.push('a[href]');
    // Include controls supplied by the current state (also those exposed by
    // More and Receipt), even if a regression set their tabIndex to -1.
    const must = new Set<Element>();
    function collect(doc: Document) {
      for (const el of doc.querySelectorAll('button, a[href], input:not([type=hidden]), textarea, select, summary, [tabindex="0"]')) {
        if (el.matches(':disabled, input[type=radio]:not(:checked)') || el.closest('[inert]') ||
            !el.getClientRects().length || getComputedStyle(el).visibility !== 'visible') continue;
        must.add(el);
      }
      for (const frame of doc.querySelectorAll('iframe')) if (frame.contentDocument && frame.getClientRects().length) collect(frame.contentDocument);
    }
    collect(document);
    const seen = new Set<Element>();
    const pass = new Set<Element>();
    const faults: string[] = [];
    const active = document.activeElement;
    const scrolls: [Element, number, number][] = [];
    function save(doc: Document) {
      for (const el of doc.querySelectorAll('*')) {
        if (el.clientHeight && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth))
          scrolls.push([el, el.scrollLeft, el.scrollTop]);
        if (el instanceof HTMLIFrameElement && el.contentDocument) save(el.contentDocument);
      }
    }
    save(document);
    const start = document.createElement('span');
    start.tabIndex = 0;
    document.body.prepend(start);
    start.focus({ preventScroll: true });
    return {
      step() {
        let doc = document;
        let e = doc.activeElement;
        while (e?.localName === 'iframe' && (e as HTMLIFrameElement).contentDocument) {
          doc = (e as HTMLIFrameElement).contentDocument!;
          e = doc.activeElement;
        }
        if (!e || e === document.body || e === start) return false;
        if (pass.has(e)) {
          faults.push('focus loop ' + e.localName);
          return false;
        }
        pass.add(e);
        seen.add(e);
        const r = e.getBoundingClientRect();
        const foot = e.closest('.ph')?.querySelector('.ph-foot');
        const sticky = foot && !foot.contains(e) && getComputedStyle(foot).position === 'sticky' && foot.getBoundingClientRect();
        const label = e.localName + (e.classList.length ? '.' + [...e.classList].join('.') : '');
        function hit(x: number, y: number) {
          let target = e!;
          for (;;) {
            const here = target.ownerDocument;
            if (!target.contains(here.elementFromPoint(x, y))) return false;
            const frame = here.defaultView!.frameElement;
            if (!frame) break;
            const box = frame.getBoundingClientRect();
            x += box.left + frame.clientLeft;
            y += box.top + frame.clientTop;
            target = frame;
          }
          const top = visualViewport?.offsetTop ?? 0;
          return y >= top && y < top + (visualViewport?.height ?? innerHeight);
        }
        // A wrapped link has a rectangle per line. The empty part of its
        // bounding box can belong to the next line of the paragraph.
        // Room hotspots follow irregular objects whose edges can intersect.
        const reachable = e.matches('a[href], .thing')
          ? [...e.getClientRects()].some(b => b.width && b.height && hit(b.left + b.width / 2, b.top + b.height / 2))
          : [r.top + 1, r.bottom - 1].every(y => hit(r.left + r.width / 2, y));
        if (!r.width || !r.height || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ||
          (sticky && r.top < sticky.bottom && r.bottom > sticky.top) ||
          !reachable)
          faults.push('focus covered ' + seen.size + ' ' + label);
        if (e instanceof HTMLElement && !open.includes(e) && e.matches('.ph-more[aria-expanded=false],.checks-open[aria-expanded=false]')) {
          open.push(e);
          return 'expand';
        }
        return true;
      },
      restart() {
        pass.clear();
        start.focus({ preventScroll: true });
      },
      finish() {
        start.remove();
        collect(document);
        if (!seen.size) faults.push('focus empty walk');
        const reached = new Set<Element>();
        for (const { name, buttons } of actions) {
          const button = buttons.find((el): el is Element => el instanceof Element && seen.has(el) && !reached.has(el));
          if (button) reached.add(button);
          else faults.push('focus missed ' + name);
        }
        for (const selector of required) if (![...seen].some(el => el.matches(selector))) faults.push('focus missed ' + selector);
        for (const el of must) if (el.isConnected && !seen.has(el))
          faults.push('focus missed ' + el.localName + '.' + el.className + ' ' + (el.getAttribute('name') ?? ''));
        for (const button of open) if (button.getAttribute('aria-expanded') === 'true') button.click();
        if (active instanceof HTMLElement && active !== document.body) active.focus({ preventScroll: true });
        else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        for (const [el, x, y] of scrolls) if (el.scrollTop !== y || el.scrollLeft !== x)
          el.scrollTo({ left: x, top: y, behavior: 'instant' });
        return { stops: seen.size, faults };
      },
    };
  }, { state, actions });
  try {
    for (;;) {
      await page.keyboard.press('Tab');
      const next = await tour.evaluate(t => t.step());
      if (!next) break;
      if (next === 'expand') {
        await page.keyboard.press('Space');
        // More inserts fields before itself in document order.
        await tour.evaluate(t => t.restart());
      }
    }
    return await tour.evaluate(t => t.finish());
  } finally {
    await tour.dispose();
    for (const { buttons } of actions) for (const button of buttons) await button.dispose();
  }
}
