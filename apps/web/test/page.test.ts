import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { firstRoom } from '../first-room';
import { withPolicy } from '../policy';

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
  // Small enough for the first answer of the server.
  expect(html.length).toBeLessThan(3600);
  // The small picture and the paper under the name come with the first styles, by day and at night.
  const css = readFileSync(join(import.meta.dirname, '../src/look/room/room.css'), 'utf8');
  expect(css.match(/--small: url\(data:image\/webp;base64,/g)).toHaveLength(2);
});

it('the policy lets our own files and WebAssembly run, and no code made from text', () => {
  const html = withPolicy('<meta charset="utf-8" /><script>go()</script><script type="module" src="/a.js"></script>');
  const scripts = /script-src ([^;]+);/.exec(html)![1]!;
  // echo -n "go()" | openssl dgst -sha256 -binary | base64
  expect(scripts).toBe("'self' 'wasm-unsafe-eval' 'sha256-5KYv+PUboo5h+0+YAtGRPbwv5d/QxzHslP4YGnUaxRw='");
  expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<script'));
});
