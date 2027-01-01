import { expect, it, vi } from 'vitest';

it('the page comes in English when the words of the reader do not come', async () => {
  document.body.innerHTML = '<div id="root"></div>';
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() { /* no lamp here */ } }));
  vi.doMock('../../src/words', async (real) => ({ ...await real<object>(), loadWords: () => Promise.reject(new Error('offline')) }));
  await import('../../src/setup/main');
  await vi.waitFor(() => { expect(document.querySelector('h1')?.textContent).toBe('Will it work for my shop?'); });
  expect(document.documentElement.lang).toBe('en');
});
