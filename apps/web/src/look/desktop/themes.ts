import type { CSSProperties } from 'react';
import type { Key } from '../../words';

// Colours for the desktop around the old program. The program's own colours are never touched.
// The pattern of each desk is something flat from a shop: a wall board, account paper, carbon copies, a drawing, the lamp at night.
export interface Theme {
  key: string;
  name: Key;
  paper: string;
  ink: string;
  /** Second ink, for lines of less weight. Still 4.5 to 1 on paper. */
  soft: string;
  /** Head of a table and chosen rows. */
  head: string;
  desk: string;
  pattern: string;
  /** Keyboard focus, on paper and on the desk. */
  focus: string;
  /** The cat is black. On a black desk only the lamp shows it. */
  cat?: readonly [string, string];
}

export const THEMES = [
  {
    key: 'shop', name: 'themeShop', paper: '#fdfdfa', ink: '#12263f', soft: '#4a5a6d', head: '#e4efed', desk: '#86b8b3', focus: '#0b3fae',
    pattern: 'radial-gradient(circle at 50% 50%, #75aaa5 0 2px, transparent 2.5px) 0 0 / 20px 20px',
  },
  {
    key: 'ledger', name: 'themeLedger', paper: '#fffffb', ink: '#1c3a29', soft: '#4b6353', head: '#e3f0e1', desk: '#cfe3cd', focus: '#0b3fae',
    pattern: 'repeating-linear-gradient(#cfe3cd 0 24px, #e6f1e2 24px 48px)',
  },
  {
    key: 'carbon', name: 'themeCarbon', paper: '#fff8f8', ink: '#3d2347', soft: '#6c4f75', head: '#fbe3e8', desk: '#e9b7c3', focus: '#0b3fae',
    pattern: 'repeating-linear-gradient(135deg, #e9b7c3 0 10px, #e4adbb 10px 20px)',
  },
  {
    key: 'blueprint', name: 'themeBlueprint', paper: '#f2f7ff', ink: '#0f2f5e', soft: '#45608a', head: '#dbe8fb', desk: '#2a5a9c', focus: '#0b3fae',
    pattern: 'linear-gradient(#3767a8 1px, transparent 1px) 0 0 / 20px 20px, linear-gradient(90deg, #3767a8 1px, transparent 1px) 0 0 / 20px 20px',
  },
  {
    key: 'slate', name: 'themeSlate', paper: '#f7f8f8', ink: '#1b2229', soft: '#535c65', head: '#e1e5e8', desk: '#9aa3aa', focus: '#0b3fae',
    pattern: 'repeating-linear-gradient(#9aa3aa 0 6px, #949da4 6px 12px)',
  },
  {
    key: 'plain', name: 'themePlain', paper: '#ffffff', ink: '#000000', soft: '#3d3d3d', head: '#ededed', desk: '#ffffff', focus: '#0b3fae',
    pattern: 'radial-gradient(circle at 50% 50%, #c9c9c9 0 1px, transparent 1.5px) 0 0 / 12px 12px',
  },
  {
    key: 'blue', name: 'themeBlue', paper: '#0b1f8f', ink: '#ffffff', soft: '#bcc8f5', head: '#122aa8', desk: '#081667', focus: '#ffff55', cat: ['#2b3a8f', '#5063c4'],
    pattern: 'none',
  },
  {
    key: 'night', name: 'themeNight', paper: '#1c1710', ink: '#ffbf5e', soft: '#c9964a', head: '#33291a', desk: '#0e0b07', focus: '#8fc2ff', cat: ['#4d3c20', '#75592a'],
    pattern: 'radial-gradient(circle at 50% 50%, #241c10 0 2px, transparent 2.5px) 0 0 / 20px 20px',
  },
] as const satisfies readonly Theme[];

export type ThemeKey = (typeof THEMES)[number]['key'];
export const themeOf = (key: ThemeKey): Theme => THEMES.find((t) => t.key === key) ?? THEMES[0];

export const themeStyle = (key: ThemeKey): CSSProperties => {
  const t = themeOf(key);
  return { '--paper': t.paper, '--ink': t.ink, '--soft': t.soft, '--head': t.head, '--desk': t.desk, '--pattern': t.pattern, '--focus': t.focus, '--pic-ink': t.ink, '--pic-paper': t.paper, '--cat': t.cat?.[0], '--cat-light': t.cat?.[1] } as CSSProperties;
};
