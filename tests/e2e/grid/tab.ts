import type { Page } from '@playwright/test';

// Send native Tab, including through the proof tools. Start before the first
// stop even if a window took focus. Restore scroll positions for the next size.
export async function walk(page: Page) {
  const tour = await page.evaluateHandle(() => {
    const seen = new Set<Element>();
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
        if (seen.has(e)) {
          faults.push('focus loop ' + e.localName);
          return false;
        }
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
        return true;
      },
      finish() {
        start.remove();
        if (active instanceof HTMLElement && active !== document.body) active.focus({ preventScroll: true });
        else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        for (const [el, x, y] of scrolls) if (el.scrollTop !== y || el.scrollLeft !== x)
          el.scrollTo({ left: x, top: y, behavior: 'instant' });
        return { stops: seen.size, faults };
      },
    };
  });
  try {
    for (;;) {
      await page.keyboard.press('Tab');
      if (!await tour.evaluate(t => t.step())) break;
    }
    return await tour.evaluate(t => t.finish());
  } finally { await tour.dispose(); }
}
