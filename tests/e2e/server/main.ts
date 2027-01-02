// The test server: the built page, the calls of the database, the gate and the socket on one address. The page never imports it.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { accept } from './socket.ts';
import { World, type Page } from './world.ts';

const PORT = Number(process.env.PORT ?? 4194);
const DIST = join(import.meta.dirname, '../../../apps/web', process.env.DIST ?? 'dist-e2e');
const FALLBACK = /^\s*"spa_fallback": "([^"]+)"/m.exec(readFileSync(join(import.meta.dirname, '../../../amplify.jsonc'), 'utf8'))?.[1];
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.json': 'application/json', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary' };

// Browsers want a safe address before they open a safe socket. The certificate lives as long as this run.
const folder = mkdtempSync(join(tmpdir(), 'e2e-'));
const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')];
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });

/** Each test has a world of its own, by the name in its header. */
const worlds = new Map<string, World>();
const worldOf = (name: string) => worlds.get(name) ?? worlds.set(name, new World()).get(name)!;
const nameIn = (request: IncomingMessage) => String(request.headers['x-world'] ?? 'default');

const body = async (request: IncomingMessage) => {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  return parts.length ? JSON.parse(Buffer.concat(parts).toString()) as Record<string, unknown> : {};
};
const json = (response: ServerResponse, status: number, value: unknown) => {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(value));
};

function file(request: IncomingMessage, response: ServerResponse, path: string) {
  // As Amplify does it: a folder gives its own page, with and without the last slash. An address of nothing gives the page
  // that amplify.jsonc names, or a bare 404. A missing file with an ending is always a bare 404.
  const pages = path.endsWith('/') ? [`${path}index.html`] : extname(path) ? [path] : [`${path}/index.html`];
  if (FALLBACK && !extname(path)) pages.push(FALLBACK);
  const name = pages.map((page) => join(DIST, normalize(page))).find((page) => page.startsWith(DIST) && existsSync(page));
  if (!name) return void response.writeHead(404, { 'content-type': 'text/plain' }).end('Not Found');
  const type = TYPES[extname(name)] ?? 'application/octet-stream';
  const bytes = readFileSync(name);
  const accepts = String(request.headers['accept-encoding'] ?? '');
  const text = /text|json|svg/.test(type);
  const how = !text ? undefined : accepts.includes('br') ? 'br' : accepts.includes('gzip') ? 'gzip' : undefined;
  const out = how === 'br' ? brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }) : how ? gzipSync(bytes) : bytes;
  response.writeHead(200, { 'content-type': type, 'cache-control': path.startsWith('/assets/') ? 'max-age=31536000' : 'no-cache', ...(how && { 'content-encoding': how }) }).end(out);
}

async function answer(request: IncomingMessage, response: ServerResponse) {
  const { pathname } = new URL(request.url!, `https://localhost:${PORT}`);
  const name = nameIn(request);
  if (pathname === '/control') return control(name, await body(request), response);
  // The Amplify client asks who is signed in before each call. A guest is nobody.
  if (pathname.startsWith('/data/auth/')) return json(response, 200, null);
  const world = worldOf(name);
  response.sendDate = world.rules.date;
  const call = pathname.match(/\/rpc\/(\w+)$/)?.[1];
  if (call) {
    if (world.rules.database === 'off') return json(response, 503, { message: 'the database is away' });
    try { return json(response, 200, world.call(call, await body(request))); } catch (error) { const { status = 400, code = 'P0001', details } = error as { status?: number; code?: string; details?: string }; return json(response, status, { code, message: String(error), details }); }
  }
  if (pathname === '/gate/door') {
    // A shop that this world does not have looks like one that has ended.
    if ((await body(request)).shopId !== world.shopId) return json(response, 410, { error: 'this shop has ended' });
    const { status, answer: said } = await world.door(`wss://localhost:${PORT}/live?world=${name}`);
    return json(response, status, said);
  }
  if (pathname === '/gate/wake') { world.asked.push('wake'); world.rung = true; return json(response, 202, { state: 'on' }); }
  if (pathname === '/gate/cut') return json(response, 202, { cutId: world.cut() });
  if (pathname.startsWith('/gate/cut/')) { const cutId = pathname.slice(10); return json(response, 200, { cutId, state: world.cutState(cutId) }); }
  return file(request, response, pathname);
}

/** Only for the tests: look into a world, or change its rules. */
function control(name: string, { set, act, rev, key }: { set?: Partial<World['rules']>; act?: string; rev?: number; key?: string }, response: ServerResponse) {
  const world = worldOf(name);
  if (set) Object.assign(world.rules, set);
  if (act === 'drop') world.dropPages();
  if (act === 'restore') world.restoreAway(rev!);
  if (act === 'late') world.late();
  if (act === 'lose') world.lose();
  if (act === 'change') world.changeRecord(key!);
  const invitation = act === 'invite' ? world.invite() : undefined;
  if (act === 'pause' || act === 'go') world.pause(act === 'pause');
  json(response, 200, { asked: world.asked, pressed: world.pressed, jobs: world.jobList(), records: world.recordList(), opened: world.opened, invitation });
}

const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (request, response) => {
  answer(request, response).catch((error: unknown) => json(response, 500, { message: String(error) }));
});

// The same names that AWS wants in the list of protocols. Without them there is no socket.
server.on('upgrade', (request, stream) => {
  const url = new URL(request.url!, `https://localhost:${PORT}`);
  const said = String(request.headers['sec-websocket-protocol'] ?? '').split(/,\s*/);
  if (!said.includes('lambda-microvms') || !said.includes('lambda-microvms.authentication.only-for-this-test') || !said.includes('lambda-microvms.port.8080')) {
    stream.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    return;
  }
  const world = worldOf(url.searchParams.get('world') ?? 'default');
  if (world.rules.silent) return;
  const page: Page = { seq: 0, send: (event) => socket.send(JSON.stringify(event)), close: () => socket.close() };
  const socket = accept(request, stream, 'lambda-microvms', { onText: (text) => world.hear(page, text), onClose: () => world.leave(page) });
  world.join(page);
});
server.listen(PORT, () => console.warn(`https://localhost:${PORT}`));
