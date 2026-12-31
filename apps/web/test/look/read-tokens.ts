/** One look of the page: a theme, with the lamp on or off. own = the colours this look sets itself. */
export interface Look { name: string; lampOff: boolean; colours: Record<string, string>; own: string[] }

const COLOUR = /--([a-z-]+):\s*(#[0-9a-f]{6})\s*;/g;
const colours = (block: string) => Object.fromEntries([...block.matchAll(COLOUR)].map((m) => [m[1]!, m[2]!]));

/** Follows the same rules as the browser: :root first, then the theme, then the theme with the lamp off. */
export function readTokens(css: string): Look[] {
  const blocks = [...css.replace(/\/\*[\s\S]*?\*\/|@import[^;]*;/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ on: m[1]!.trim(), set: colours(m[2]!) }));
  const base = Object.assign({}, ...blocks.filter((b) => /^:root/.test(b.on) && !b.on.includes('data-theme')).map((b) => b.set)) as Record<string, string>;
  const names = [...new Set(blocks.flatMap((b) => [...b.on.matchAll(/data-theme='([a-z]+)'/g)].map((m) => m[1]!)))];
  return names.flatMap((name) => {
    const light = blocks.filter((b) => b.on.includes(`data-theme='${name}'`) && !b.on.includes('data-lamp'));
    const dark = blocks.filter((b) => b.on.includes(`data-theme='${name}'`) && b.on.includes("data-lamp='off'"));
    const lit = Object.assign({}, base, ...light.map((b) => b.set)) as Record<string, string>;
    const own = Object.assign({}, ...dark.map((b) => b.set)) as Record<string, string>;
    return [
      { name, lampOff: false, colours: lit, own: light.flatMap((b) => Object.keys(b.set)) },
      { name: `${name}, lamp off`, lampOff: true, colours: { ...lit, ...own }, own: Object.keys(own) },
    ];
  });
}

function brightness(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast of two colours by the WCAG formula. A colour that is missing gives 0, so it fails. */
export function contrast(a: string | undefined, b: string | undefined): number {
  if (!a || !b) return 0;
  const [hi, lo] = [brightness(a), brightness(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
