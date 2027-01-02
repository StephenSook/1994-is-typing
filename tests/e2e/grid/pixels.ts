import type { Locator } from '@playwright/test';

// Compare the computed solid ink to the actual backing at the glyph pixels.
// The second exposure keeps layout, gradients and the room picture intact.
async function exposure(el: Locator) {
  await el.scrollIntoViewIfNeeded();
  const shot = async () => (await el.screenshot()).toString('base64');
  const first = await shot();
  const color = await el.evaluate((node: HTMLElement) => {
    const color = getComputedStyle(node).color;
    const mask = document.createElement('span');
    mask.style.visibility = 'hidden';
    mask.style.display = 'contents';
    mask.append(...node.childNodes);
    node.append(mask);
    return color;
  });
  try {
    const back = await shot();
    return await el.evaluate(async (_, { first, back, color }) => {
      const read = async (png: string) => {
        const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0));
        const img = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        return { pixels: ctx.getImageData(0, 0, img.width, img.height).data, width: img.width };
      };
      const [{ pixels: a, width }, { pixels: b }] = await Promise.all([read(first), read(back)]);
      if (a.length !== b.length) throw Error('Moving label');
      const linear = (c: number) => c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4;
      const light = (r: number, g: number, b: number) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
      const rgb = color.match(/\d+/g)!.map(Number);
      const ink = light(rgb[0]!, rgb[1]!, rgb[2]!);
      let ratio = Infinity;
      const pixels: number[] = [];
      for (let i = 0; i < a.length; i += 4) {
        if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2]) continue;
        pixels.push(i);
        const paper = light(b[i]!, b[i + 1]!, b[i + 2]!);
        ratio = Math.min(ratio, (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05));
      }
      // Invisible ink is a failure too.
      return { ratio: isFinite(ratio) ? ratio : 1, pixels, width };
    }, { first, back, color });
  } finally {
    await el.evaluate(node => { const mask = node.firstElementChild!; mask.replaceWith(...mask.childNodes); });
  }
}

export async function contrast(el: Locator) {
  return (await exposure(el)).ratio;
}

// Put plain text above every cover, including pseudo elements on the
// original title. Keep the same subpixel origin, line breaks and type.
export async function verdictInk(el: Locator) {
  const actual = await exposure(el);
  if (actual.ratio <= 1) return 'invisible';
  const copy = el.page().locator('[data-ink-copy]');
  await el.evaluate(title => {
    const box = title.getBoundingClientRect(), css = getComputedStyle(title);
    const ref = document.createElement('div');
    ref.dataset.inkCopy = '';
    ref.textContent = title.textContent;
    ref.popover = 'manual';
    ref.dir = css.direction === 'rtl' ? 'rtl' : 'ltr';
    for (const prop of ['font', 'font-kerning', 'font-variation-settings', 'letter-spacing', 'word-spacing', 'line-height',
      'white-space', 'text-wrap', 'text-align', 'text-transform', 'overflow-wrap', 'word-break', 'padding', 'color'])
      ref.style.setProperty(prop, css.getPropertyValue(prop));
    Object.assign(ref.style, { position: 'fixed', inset: 'auto', left: box.left + 'px', top: box.top + 'px',
      boxSizing: 'border-box', width: box.width + 'px', height: 'auto', maxHeight: 'none', overflow: 'visible', border: 'none', margin: '0' });
    document.body.append(ref);
    ref.showPopover();
  });
  try {
    const whole = await exposure(copy);
    const seen = new Set(actual.pixels);
    if (!whole.pixels.length || whole.width !== actual.width || whole.pixels.some(i => !seen.has(i))) return 'hidden';
    return undefined;
  } finally { await copy.evaluate(node => node.remove()); }
}
