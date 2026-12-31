// Puts one function into `dist/`: one file with everything it uses, so AWS runs what the lock file says.
// Run from the folder of the function: node ../shared/bundle.ts [file to lay beside it ...]
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { build } from 'rolldown';

await rm('dist', { recursive: true, force: true });
await mkdir('dist');
await build({ input: 'src/index.ts', platform: 'node', output: { file: 'dist/index.mjs', format: 'esm', codeSplitting: false }, logLevel: 'warn' });
// What wasm-pack makes for Node is the older kind of module.
await writeFile('dist/package.json', '{"type":"commonjs"}\n');
for (const file of process.argv.slice(2)) await cp(file, `dist/${basename(file)}`);
