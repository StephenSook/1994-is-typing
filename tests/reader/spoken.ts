// Writes down what was given by the page and what was spoken, next to each other.
import { mkdirSync, writeFileSync } from 'node:fs';
import { release } from 'node:os';
import { join } from 'node:path';
import type { Given, Heard } from './rules.ts';

export interface Walk { name: string; voice: string; browser: string; start: number; given: Given[]; heard: Heard[]; steps: Heard[]; faults: string[]; /** Why the walk came to no end, or nothing. */ stopped: string }

const OUT = join(import.meta.dirname, 'out');
const cell = (words: string) => words.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

export function write(walk: Walk) {
  const rows = [
    ...walk.steps.map((one) => ({ ...one, who: 'person' })),
    ...walk.given.map((one) => ({ ...one, who: 'page' })),
    ...walk.heard.map((one) => ({ ...one, who: walk.voice })),
  ].sort((a, b) => a.at - b.at);
  const real = walk.voice === 'VoiceOver';
  const text = [
    `## ${walk.name}`, '',
    real ? `VoiceOver on macOS (Darwin ${release()}), WebKit ${walk.browser}, commit ${process.env.GITHUB_SHA ?? 'unknown'}, run ${process.env.GITHUB_RUN_ID ?? 'unknown'}.` : 'REHEARSAL. No screen reader ran and nothing was spoken. These lines only show that the script works.',
    '', '| Seconds | Who | Words |', '|---:|---|---|',
    ...rows.map((row) => `| ${((row.at - walk.start) / 1000).toFixed(1)} | ${row.who} | ${cell(row.words) || '(nothing)'} |`),
    '', walk.faults.length ? `Faults:\n\n${walk.faults.map((fault) => `- ${cell(fault)}`).join('\n')}` : walk.stopped ? `It stopped before its end: ${cell(walk.stopped)}` : 'No fault found by the rules.', '',
  ].join('\n');
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `${real ? 'spoken' : 'rehearsal'}-${walk.name.replace(/\W+/g, '-').toLowerCase()}`);
  writeFileSync(`${file}.md`, text);
  writeFileSync(`${file}.json`, JSON.stringify(walk, null, 1));
}
