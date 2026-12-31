// Puts /proof into the build as finished HTML. vite.config.ts wraps its settings in `withProof`.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Plugin, UserConfig } from 'vite';
import { CostForm } from './CostForm.tsx';
import { readNumbers } from './numbers.ts';
import { Page } from './Page.tsx';
import { readSave } from './save.ts';

export function proofHtml(): string {
  const numbers = readNumbers();
  return renderToStaticMarkup(createElement(Page, { numbers, save: readSave(numbers) }));
}

export function costHtml(): string {
  return renderToStaticMarkup(createElement(CostForm, readNumbers().example));
}

const plugin: Plugin = {
  name: 'proof',
  // Before Vite looks for pictures, so the old screen gets its place in the build.
  transformIndexHtml: { order: 'pre', handler: (html) => html.replace('%PROOF%', proofHtml).replace('%COST%', costHtml) },
};

export const withProof = <T extends UserConfig>(config: T): T => ({
  ...config,
  plugins: [...(config.plugins ?? []), plugin],
  build: { ...config.build, rolldownOptions: { ...config.build?.rolldownOptions, input: { main: 'index.html', proof: 'proof/index.html', cost: 'proof/cost.html', compare: 'proof/compare.html' } } },
});
