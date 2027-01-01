// The programs that we tested ourselves, by the list of files and hashes that stands in the repo beside each of them. Only the worker of this
// page has these lists, so they come with it, before a person has chosen anything.
import type { Known } from './known';
import { dosName } from './shapes';

const lists = import.meta.glob<string>('../../../../programs/*/FILES.sha256', { query: '?raw', import: 'default', eager: true });
const names = import.meta.glob<string>('../../../../programs/*/manifest.json', { import: 'name', eager: true });
const starts = import.meta.glob<{ command: string }>('../../../../programs/*/manifest.json', { import: 'start', eager: true });

/** The source code beside some of them is not for a shop, so it is left out. */
export const KNOWN: readonly Known[] = Object.entries(lists).map(([path, text]) => ({
  name: names[path.replace('FILES.sha256', 'manifest.json')]!,
  // A setting can stand in front of it, as in "set CLIPPER=F40;CAM3.EXE".
  start: dosName(starts[path.replace('FILES.sha256', 'manifest.json')]!.command.split(';').at(-1)!.trim()),
  files: new Map([...text.matchAll(/^([0-9a-f]{64}) [ *](?:files|book)\/(.+)$/gm)].map(([, hash, file]) => [dosName(file!), hash!])),
}));
