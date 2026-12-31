import { createHash } from 'node:crypto';

/**
 * What the built page may load and run, written into the page itself. Only our own files run, and WebAssembly, which the
 * practice copy needs. Code made from text never runs. The old computer has a new address each time it wakes up, so
 * the page may talk to any https and wss address.
 */
export function withPolicy(html: string): string {
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => `'sha256-${createHash('sha256').update(code!).digest('base64')}'`);
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${inline.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    // blob: is how the 3D room reads its own pictures.
    "connect-src 'self' https: wss: blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return html.replace('<meta charset="utf-8" />', `$&\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
}
