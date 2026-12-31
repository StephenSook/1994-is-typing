import type { Key } from '../../words';

/** The desks to choose from, in the order of the menu. Their colours are in themes.css. */
export const THEMES = [
  { key: 'shop', name: 'themeShop' },
  { key: 'ledger', name: 'themeLedger' },
  { key: 'carbon', name: 'themeCarbon' },
  { key: 'blueprint', name: 'themeBlueprint' },
  { key: 'slate', name: 'themeSlate' },
  { key: 'plain', name: 'themePlain' },
  { key: 'blue', name: 'themeBlue' },
  { key: 'night', name: 'themeNight' },
] as const satisfies readonly { key: string; name: Key }[];

export type ThemeKey = (typeof THEMES)[number]['key'];
