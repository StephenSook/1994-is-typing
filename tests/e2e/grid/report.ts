import { isDeepStrictEqual } from 'node:util';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { manifest } from './manifest.ts';
import { plans, variants, forState } from './run.ts';

const out = process.env.GRID ?? '/tmp/grid';
const { build, run } = manifest(out);
let tabStops = 0, desktopCases = 0, desktopControls = 0;
for (const file of readdirSync(out).filter(f => f.endsWith('.jsonl'))) {
  if (!plans.some((_, index) => file === index + '.jsonl')) throw Error('Unknown shard ' + file);
}
const cases: Record<string, Record<string, number[]>> = {};
const faults: string[] = [];
const counts: Record<string, number> = {
  scroll: 0, clip: 0, overlap: 0, target: 0, saved: 0, language: 0, direction: 0,
  mirror: 0, 'english?': 0, icon: 0, console: 0, exception: 0,
};
const savedVisibility: Record<string, { measured: number; outside: number }> = {};
let failedBeyondConsole = 0;
const locations: Record<string, Record<string, number>> = {};
const signatures: number[][] = [];
const signatureIds = new Map<string, number>();
const missing: string[] = [];
let measured = 0;
let failed = 0;
let expected = 0;
let repeated = 0;
type Row = { run: number; stops: number; desktop: number; build: string; shard: number; lang: string; group: string; variant: typeof variants[number];
  state: string; v: number; faults: string[]; errors: string[] };

for (const [i, { lang, states, group }] of plans.entries()) {
  const path = join(out, i + '.jsonl');
  const observed = new Map<string, Set<string>>();
  if (existsSync(path)) for (const line of readFileSync(path, 'utf8').trim().split('\n')) {
    const row = JSON.parse(line) as Row;
    if (row.run !== run || !Number.isSafeInteger(row.stops) || row.stops < 0 ||
        !Number.isSafeInteger(row.desktop) || row.desktop < 0 || row.shard !== i || row.build !== build || row.lang !== lang || row.group !== group ||
        !states.includes(row.state) || !Number.isInteger(row.v) || !row.variant ||
        !isDeepStrictEqual(row.variant, forState(row.state)[row.v]) ||
        ![row.errors, row.faults].every(list => Array.isArray(list) && list.every(f => typeof f === 'string')))
      throw Error('Wrong shard ' + i + ' at ' + row.state + '/' + row.v);
    tabStops += row.stops;
    desktopControls += row.desktop;
    if (row.desktop) desktopCases++;
    const key = row.state + '/' + row.v;
    if (observed.has(key)) repeated++;
    observed.set(key, new Set([...(observed.get(key) ?? []), ...row.faults, ...row.errors]));
  }
  for (const state of states) {
    const list = (cases[lang] ??= {})[state] = [] as number[];
    for (const v of forState(state).keys()) {
      expected++;
      const found = observed.get(state + '/' + v);
      if (!found) { list.push(-1); continue; }
      measured++;
      if (found.size) failed++;
      const variant = variants[v]!;
      if (state === 'saved' && [320, 360, 390].includes(variant.width)) {
        const total = savedVisibility[variant.width + 'px/' + variant.scale + '%'] ??= { measured: 0, outside: 0 };
        total.measured++;
        if ([...found].some(f => f.startsWith('saved '))) total.outside++;
      }
      const kinds = new Set([...found].map(f => {
        const issue = f.replace(/^(cost|compare)\.html /, '');
        if (issue.startsWith('console ')) return issue.endsWith('/favicon.ico') ? 'icon' : 'console';
        if (issue.startsWith('axe ')) return issue.split(' ').slice(0, 3).join(' ');
        return issue.split(' ')[0]!;
      }));
      if ([...kinds].some(kind => kind !== 'icon' && kind !== 'console')) failedBeyondConsole++;
      const byPage = locations[group === 'proof' || group === 'learn' ? group : 'shop'] ??= {};
      for (const kind of kinds) {
        counts[kind] = (counts[kind] ?? 0) + 1;
        byPage[kind] = (byPage[kind] ?? 0) + 1;
      }
      const ids = [...found].map(f => {
        if (!faults.includes(f)) faults.push(f);
        return faults.indexOf(f);
      }).sort((a, b) => a - b);
      const key = ids.join(',');
      let index = signatureIds.get(key);
      if (index === undefined) {
        index = signatures.push(ids) - 1;
        signatureIds.set(key, index);
      }
      list.push(index);
    }
    if (list.includes(-1)) missing.push(lang + '/' + state);
  }
}
const result = {
  build, run, tabStops, acceptedSmallDesktopTargets: { cases: desktopCases, controls: desktopControls },
  expected, measured, omitted: expected - measured, repeated, failed, passed: measured - failed, counts, failedBeyondConsole, locations, savedVisibility, missing,
  format: 'cases[language][state][variant index] is a zero-based index into signatures, or -1 for absent. Each signature lists every applicable zero-based fault index. Counts are affected cases, categories can overlap.',
  scope: 'Chromium. Landscape at 844 by 390. Shop views at 1100 by 480 and own keyboard views at desktop widths are seated. Only idle simulates visual heights of 490, 140 and 160. The form uses a real checked submission with replayed snapshots. Door and cut states name network replies. Proof has all details open, learner is paused. Console errors apply from occurrence through the rest of that visit. English candidates exclude shared local vocabulary and draft verdict glosses. Text ranges are checked against glyph bounds. Requested HTTP failures are matched by endpoint and status.',
  variants, keyboardVariants: forState('keyboard_mine'), shopVariants: forState('idle'), faults, signatures, cases,
};
const json = JSON.stringify(result, null, 1)
  .replace(/\[\s*(-?\d+(?:,\s*-?\d+)*)\s*\]/g, (_, ids: string) => '[' + ids.replace(/\s/g, '') + ']')
  .replace(/[\u2013\u2014\u2018\u2019\u201c\u201d]/g,
  c => '\\u' + c.charCodeAt(0).toString(16));
writeFileSync(process.env.GRID_REPORT ?? join(import.meta.dirname, '../../../docs/results/grid.json'), json + '\n');
console.warn({ expected, measured, failed, repeated, counts, omitted: expected - measured });
if (missing.length || repeated || failed) process.exitCode = 1;
