import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('the page says what it is with scripts off', () => {
  const html = readFileSync(join(import.meta.dirname, '../index.html'), 'utf8');
  const root = html.slice(html.indexOf('<div id="root">'), html.indexOf('<script'));
  expect(root).toContain('<h1>1994 Is Typing</h1>');
  expect(root).toMatch(/<p>[^<]{40,160}<\/p>/);
});
