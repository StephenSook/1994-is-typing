// Puts the small pages into the build: /join, and the page for a wrong address. vite.config.ts wraps its settings in `withSidePages`.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Plugin, UserConfig } from 'vite';
import { wordsFor } from '../words';
import { en } from '../words/en';
import { Card } from './Card.tsx';
import { Lost } from './Lost.tsx';

const words = wordsFor({ lang: 'en', words: en, checked: null, doubts: [] });
const BEFORE_SCRIPTS: Record<string, () => string> = {
  '%LOST%': () => renderToStaticMarkup(createElement(Lost, { words })),
  '%EMPTY%': () => renderToStaticMarkup(createElement(Card, { words })),
};

const plugin: Plugin = {
  name: 'side-pages',
  transformIndexHtml: { order: 'pre', handler: (html) => Object.entries(BEFORE_SCRIPTS).reduce((out, [mark, make]) => (out.includes(mark) ? out.replace(mark, make) : out), html) },
};

export const withSidePages = <T extends UserConfig>(config: T): T => {
  const rolldownOptions = config.build?.rolldownOptions;
  const input = { ...(rolldownOptions?.input as Record<string, string>), join: 'join/index.html', lost: '404.html' };
  return { ...config, plugins: [...(config.plugins ?? []), plugin], build: { ...config.build, rolldownOptions: { ...rolldownOptions, input } } };
};
