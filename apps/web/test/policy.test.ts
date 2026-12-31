// @vitest-environment node
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { build, resolveConfig } from 'vite';
import { afterEach, expect, it, vi } from 'vitest';

const root = join(import.meta.dirname, '..');
const config = { root, configFile: join(root, 'vite.config.ts'), logLevel: 'silent' } as const;
const machine = 'wss://*.lambda-microvm.us-east-1.on.aws';

afterEach(() => vi.unstubAllEnvs());

function settings(backend: string, gate: string, key = 'test') {
  vi.stubEnv('VITE_BACKEND_URL', backend);
  vi.stubEnv('VITE_GATE_URL', gate);
  vi.stubEnv('VITE_BACKEND_KEY', key);
}

async function pages(outDir = 'dist') {
  const result = await build({ ...config, build: { write: false, outDir } });
  if (Array.isArray(result) || !('output' in result)) throw Error('Expected one build');
  expect(result.output.map(file => file.fileName)).toContainEqual(expect.stringMatching(/pc\.worker-.*\.js$/));
  const html = new Map<string, string>();
  for (const file of result.output) {
    if (file.type === 'asset' && file.fileName.endsWith('.html')) html.set(file.fileName, String(file.source));
  }
  return html;
}

function check(html: string, connections: string) {
  const rules = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)![1]!;
  expect(rules.split('; ').filter(rule => rule.startsWith('connect-src '))).toEqual(['connect-src ' + connections]);
  const first = html.slice(0, html.search(/<script|<link|<body/));
  expect(first).toContain('<meta name="referrer" content="no-referrer"');
  expect(first).toContain(rules);
  expect(rules).toContain("default-src 'none'");
  expect(rules).toContain("style-src 'self';");
  expect(rules).toContain("font-src 'self'");
  expect(rules).toContain("object-src 'none'");
  expect(rules).toContain("base-uri 'none'");
  expect(rules).toContain("form-action 'none'");
  expect(rules).not.toContain("'unsafe-eval'");
  expect(html).not.toMatch(/frame-ancestors|http-equiv="Permissions-Policy"/i);
  return rules;
}

it('without a server the practice copy has its own worker, WebAssembly and the local room', async () => {
  settings('', '', '');
  const made = await pages();
  const html = made.get('index.html')!;
  const rules = check(html, "'self' blob:");
  const room = /<script>([\s\S]+?)<\/script>/.exec(html)![1]!;
  const hash = createHash('sha256').update(room).digest('base64');
  expect(rules).toContain(`script-src 'self' 'wasm-unsafe-eval' 'sha256-${hash}'`);
  expect(rules).toContain("worker-src 'self'");
  expect(rules).toContain("frame-src 'none'");
  expect(rules).toContain("style-src-attr 'unsafe-inline'");
  expect(rules).toContain("img-src 'self' data: blob:");
  check(made.get('join/index.html')!, "'self'");
});

it('the preview gate is on this site and the invitation needs only the database', async () => {
  settings(' https://PREVIEW.example:8443/data/ ', '/gate');
  const made = await pages();
  check(made.get('index.html')!, `'self' blob: https://preview.example:8443 ${machine}`);
  check(made.get('join/index.html')!, "'self' https://preview.example:8443");
});

it('only the live page gets both servers and the socket', async () => {
  settings('https://shop.example/', 'https://gate.example/api');
  const made = await pages();
  check(made.get('index.html')!, `'self' blob: https://shop.example https://gate.example ${machine}`);
  check(made.get('join/index.html')!, "'self' https://shop.example");
  const learn = check(made.get('learn/index.html')!, "'self'");
  expect(learn).toContain("worker-src 'self'");
  expect(learn).toContain("'wasm-unsafe-eval'");
  for (const page of ['404.html', 'proof/cost.html', 'proof/compare.html']) check(made.get(page)!, "'self'");
  const proof = made.get('proof/index.html')!;
  expect(check(proof, "'self'")).toContain("frame-src 'self'");
  expect(proof.match(/<iframe [^>]*allow="camera 'none'; microphone 'none'; geolocation 'none'"/g)).toHaveLength(2);
});

it('the local test server uses its own socket on the test port', async () => {
  settings('/data', '/gate');
  vi.stubEnv('PORT', '4195');
  const made = await pages('dist-e2e');
  check(made.get('index.html')!, "'self' blob: wss://localhost:4195");
});

it('two paths on one host add one origin', async () => {
  settings('https://shop.example:443/data', 'https://shop.example/gate');
  const made = await pages();
  check(made.get('index.html')!, `'self' blob: https://shop.example ${machine}`);
});

it('an incomplete setup fails the actual build', async () => {
  settings('', '/gate');
  await expect(pages()).rejects.toThrow(/VITE_BACKEND_URL/);
});

it.each([
  ['VITE_BACKEND_URL', 'http://shop.example'],
  ['VITE_BACKEND_URL', 'https://*.example'],
  ['VITE_BACKEND_URL', 'https://name@shop.example'],
  ['VITE_BACKEND_KEY', ' '],
  ['VITE_BACKEND_KEY', 'two\nlines'],
  ['VITE_GATE_URL', ''],
  ['VITE_GATE_URL', '//gate.example'],
  ['VITE_GATE_URL', '/\\gate.example'],
  ['VITE_GATE_URL', 'gate.example'],
  ['VITE_GATE_URL', 'https://gate.example?name'],
  ['VITE_GATE_URL', 'https://gate.example/#name'],
  ['VITE_GATE_URL', 'https://gate.example/ another'],
  ['VITE_GATE_URL', 'https://gate.example/"><script>'],
  ['VITE_GATE_URL', 'https://gate.example;script-src'],
  ['VITE_GATE_URL', 'https://gate.example:99999'],
])('a bad %s stops the build before it writes files (%s)', async (name, value) => {
  settings('/data', '/gate');
  vi.stubEnv(name, value);
  await expect(resolveConfig(config, 'build').then(() => 'accepted')).rejects.toThrow(name);
});
