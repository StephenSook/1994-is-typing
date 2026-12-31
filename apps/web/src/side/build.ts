// Puts the small pages into the build: /join, and the page for a wrong address. vite.config.ts wraps its settings in `withSidePages`.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Plugin, UserConfig } from 'vite';
import { en, type Key } from '../words/en.ts';
import type { Said } from '../words/use';
import { Card } from './Card.tsx';
import { Lost } from './Lost.tsx';

// The reader's own words come with the script. Before that it is plain English, and none of these lines has a number in it.
const words = { t: (key: Key) => en[key] } as unknown as Said;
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
