// The files of the practice copy from a host that goes silent, or that is only slow.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { get } from '../../src/local/load';

const PIECE = Buffer.alloc(1000, 7);
const server = createServer((ask, answer) => {
  if (ask.url === '/never') return;
  if (ask.url === '/missing') { answer.writeHead(404).end(); return; }
  answer.write(PIECE);
  if (ask.url === '/stops') return;
  let left = 4;
  const more = setInterval(() => { if (left-- > 0) answer.write(PIECE); else { clearInterval(more); answer.end(); } }, 150);
});
let at = '';
beforeAll(async () => { await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); }); at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
afterAll(() => { server.closeAllConnections(); server.close(); });

it.each(['/never', '/stops'])('a host that sends nothing any more: the page does not wait for ever (%s)', async (path) => {
  await expect(get(at + path, 400)).rejects.toThrow('nothing came for a file');
});
it('a slow host takes longer than the limit in all, and its file comes', async () => {
  expect(await get(`${at}/slow`, 400)).toHaveLength(5000);
});
it('a file that is not there', async () => { await expect(get(`${at}/missing`, 400)).rejects.toThrow('404'); });
