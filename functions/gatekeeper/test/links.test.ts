import { expect, test } from 'vitest';
import { linksOnAws } from '../src/links.ts';

const links = linksOnAws('books', { region: 'us-east-1', credentials: { accessKeyId: 'example', secretAccessKey: 'example' } });

test('an address to write works once, for one name, and with any file', async () => {
  const { url, headers } = await links.write('shops/a/b');
  const u = new URL(url);
  expect([u.pathname, u.searchParams.get('X-Amz-Expires'), headers]).toEqual(['/shops/a/b', '300', { 'if-none-match': '*' }]);
  expect(u.searchParams.get('X-Amz-SignedHeaders')).toBe('host;if-none-match');
  expect([...u.searchParams.keys()].filter((k) => /checksum/i.test(k))).toEqual([]);
});

test('an address to read names the very version', async () => {
  expect(new URL(await links.read('shops/a/b', 'v7')).searchParams.get('versionId')).toBe('v7');
  expect(new URL(await links.read('shops/a/b', null)).searchParams.has('versionId')).toBe(false);
});
