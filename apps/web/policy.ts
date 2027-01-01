import { createHash } from 'node:crypto';

// Spike 2b uses a fresh Lambda MicroVM name in us-east-1. AWS shows the suffix in
// docs.aws.amazon.com/lambda/latest/dg/microvms-getting-started.html.
const machine = 'wss://*.lambda-microvm.us-east-1.on.aws';

/** A path starting at the root already has permission through 'self'. Never put raw settings in HTML. */
function origin(name: string, value: string): string {
  const error = Error(`${name} must be an HTTPS URL or a path starting with one slash, without credentials, query or fragment`);
  if (/[\s\\?#<>"'*,;]/.test(value)) throw error;
  if (/^\/(?!\/)/.test(value)) return "'self'";
  const url = URL.parse(value);
  if (!url || !/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/|$)/i.test(value) || url.port === '0') throw error;
  const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (url.hostname.length > 253 || !url.hostname.split('.').every(part => label.test(part))) throw error;
  return url.origin;
}

export function servers(env: Record<string, string>, outDir: string) {
  const backend = env.VITE_BACKEND_URL?.trim();
  const gate = env.VITE_GATE_URL?.trim();
  const key = env.VITE_BACKEND_KEY?.trim();
  if (!backend && !gate && !key) return null;
  if (!backend || !gate || !key) throw Error('Set VITE_BACKEND_URL, VITE_BACKEND_KEY and VITE_GATE_URL together, or leave all three empty');
  if (/[^!-~]/.test(key)) throw Error('VITE_BACKEND_KEY must be one printable ASCII value without spaces');

  // tests/e2e/server/main.ts serves its own socket. Some browsers need an explicit wss source even on the same site.
  let socket = machine;
  if (outDir === 'dist-e2e' && backend === '/data' && gate === '/gate') {
    const port = Number(process.env.PORT ?? 4194);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('PORT must be a valid test server port');
    socket = `wss://localhost:${port}`;
  }
  return { backend: origin('VITE_BACKEND_URL', backend), gate: origin('VITE_GATE_URL', gate), socket };
}

export function withPolicy(html: string, path = '/index.html', live: ReturnType<typeof servers> = null): string {
  const main = path === '/index.html';
  const proof = path === '/proof/index.html';
  const connections = new Set(["'self'"]);
  // The 3D room reads pictures packed inside its own file as local blobs.
  if (main) connections.add('blob:');
  if (live && (main || path === '/join/index.html')) connections.add(live.backend);
  if (live && main) connections.add(live.gate).add(live.socket);

  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => `'sha256-${createHash('sha256').update(code!).digest('base64')}'`);
  const policy = [
    "default-src 'none'",
    ["script-src 'self' 'wasm-unsafe-eval'", ...inline].join(' '),
    "style-src 'self'",
    // The room and the learner set sizes on individual elements.
    main || path === '/learn/index.html' ? "style-src-attr 'unsafe-inline'" : "style-src-attr 'none'",
    "font-src 'self'",
    main ? "img-src 'self' data: blob:" : "img-src 'self'",
    "worker-src 'self'",
    proof ? "frame-src 'self'" : "frame-src 'none'",
    `connect-src ${[...connections].join(' ')}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  const charset = '<meta charset="utf-8" />';
  if (!html.includes(charset)) throw Error(`Cannot put the policy in ${path}: missing ${charset}`);
  // The host cannot set Permissions-Policy headers. Limit the two tools embedded in the proof page.
  if (proof) html = html.replaceAll('<iframe ', `<iframe allow="camera 'none'; microphone 'none'; geolocation 'none'" `);
  return html.replace(charset, `$&
    <meta name="referrer" content="no-referrer" />
    <meta http-equiv="Content-Security-Policy" content="${policy}" />
    <link rel="icon" type="image/svg+xml" href="/monitor.svg" />`);
}
