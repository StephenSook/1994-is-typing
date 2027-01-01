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

// A centre hit can survive when only a thin stripe of each letter remains.
// Compare each ink pixel against the same text without its clips.
export async function verdictInk(el: Locator) {
  const actual = await exposure(el);
  const clips = await el.evaluateHandle(title => {
    const restore: (() => void)[] = [];
    // Titles are plain words. A hidden inline run must contribute its ink
    // to the reference even when its neighbours still reach both edges.
    if (title.childElementCount) {
      const children = [...title.childNodes];
      restore.push(() => title.replaceChildren(...children));
      title.replaceChildren(title.textContent ?? '');
    }
    for (let node: HTMLElement | null = title as HTMLElement; node; node = node.parentElement) {
      const { style } = node;
      const css = getComputedStyle(node);
      for (const prop of ['clip-path', 'mask-image', 'overflow-x', 'overflow-y']) {
        const overflow = prop.startsWith('overflow');
        const current = css.getPropertyValue(prop);
        if (overflow ? !['hidden', 'clip'].includes(current) : current === 'none') continue;
        const value = style.getPropertyValue(prop), priority = style.getPropertyPriority(prop);
        restore.push(() => style.setProperty(prop, value, priority));
        style.setProperty(prop, overflow ? 'visible' : 'none', 'important');
      }
    }
    return restore;
  });
  try {
    if (await clips.evaluate(list => list.length)) {
      const whole = await exposure(el);
      const seen = new Set(actual.pixels);
      if (whole.width !== actual.width || whole.pixels.some(i => !seen.has(i))) return 'hidden';
    }
    return actual.ratio <= 1 ? 'invisible' : undefined;
  } finally {
    await clips.evaluate(list => list.forEach(restore => restore()));
    await clips.dispose();
  }
}
