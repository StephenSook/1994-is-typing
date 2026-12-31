import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { firstRoom } from '../first-room';

it('the page says what it is with scripts off', () => {
  const html = readFileSync(join(import.meta.dirname, '../index.html'), 'utf8');
  const root = html.slice(html.indexOf('<div id="root">'), html.indexOf('<script'));
  expect(root).toContain('<h1>1994 Is Typing</h1>');
  expect(root).toMatch(/<p[^>]*>[^<]{40,160}<\/p>/);
});

it('the room is a picture in the page itself, and a phone does not load it first', () => {
  const html = firstRoom();
  expect(html).toMatch(/^<div id="room-first" class="backroom">.*<img /s);
  // The first source that fits is the one a browser takes. For a small window that is one invisible dot.
  expect(html.slice(html.indexOf('data-light="day">'))).toMatch(/^data-light="day"><source media="\(max-width: 767\.98px\),[^"]*" srcset="data:image\/gif/);
  expect(html.match(/url\(data:image\/webp;base64,/g)).toHaveLength(1);
  // Large enough to give the name its light paper, small enough for the first answer of the server.
  expect(html.length).toBeLessThan(4500);
});
