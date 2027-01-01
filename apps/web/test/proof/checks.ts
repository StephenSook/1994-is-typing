// What the /proof tests ask of docs/proof/numbers.json. Each check gives a list of faults, so a test can also show that it finds one.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Done, type Numbers, REPO, type Says } from '../../src/proof/numbers.ts';
import { readSave } from '../../src/proof/save.ts';

const text = (file: string) => readFileSync(join(REPO, file), 'utf8');
const json = (file: string) => JSON.parse(text(file));
export const done = (n: Numbers): Done[] => n.groups.flatMap((g) => g.entries).filter((e): e is Done => e.result !== null);

/** The numbers in a text. "S3", "2d" and "proof-run" are names. A comma inside a number is dropped. */
export const digits = (words: string) => [...words.matchAll(/(?<![\w./-])\d[\d,]*(?:\.\d+)?(?![\w/])/g)].map((m) => m[0].replaceAll(',', ''));

const troubles = (n: Numbers) => n.troubles.flatMap((t) => [...t.wrong, ...t.untried]);
const sources = (n: Numbers): Says[] => [
  ...done(n).flatMap((e) => [...e.sources, ...(e.more ?? []), ...('line' in e.when ? [e.when] : [])]),
  ...n.limits.map((l) => l.source), n.picture.screen, n.picture.bytes,
  ...troubles(n).map((t) => t.source), ...n.receipts.map((r) => r.source), n.receiptRule,
];

/** Each quoted text must stand on its line, word for word. */
export function wrongLines(n: Numbers): string[] {
  return sources(n).flatMap((s) => {
    const lines = text(s.file).split('\n');
    if (lines[s.line - 1]?.includes(s.text)) return [];
    const now = lines.findIndex((l) => l.includes(s.text)) + 1;
    return [`${s.file}:${s.line} does not say "${s.text}". ${now ? `It is on line ${now} now` : 'It is nowhere in that file'}`];
  });
}

/** The same counts, made again from the raw rows, the recorded save or the tables of the reports. */
export function counted(n: Numbers): Record<string, Record<string, number>> {
  const row = (file: string, start: string) => text(file).split('\n').find((l) => l.startsWith(`| ${start} |`))!.split('|').slice(2).map((c) => Number(c.replaceAll(',', '').split('/')[0]));

  const save = readSave(n);
  const same = save.receipt.fields.filter((f) => f.asked === f.found && f.shown.replace(/[^\dA-Z]/g, '') === f.asked.replace(/[^\dA-Z]/g, '')).length;

  const kills = text('spikes/2c/results.jsonl').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.kind === 'plug' && !['mid-upload', 'random'].includes(r.point));
  const points = new Map<string, number>();
  for (const { point } of kills) points.set(point, (points.get(point) ?? 0) + 1);
  const sum = (key: string) => kills.reduce((all, r) => all + r[key], 0);

  const spec = text('docs/spikes/2f.md').split('\n').filter((l) => /^\| [A-DF] \|/.test(l));
  const large = text('spec/check.sh').match(/LossLimit = \d+\/LossLimit = (\d+)\//)!;
  const { wakes } = json('spikes/2b/results/main.json');
  const { many } = json('spikes/2b/results/many-10.json');

  const access = text('spikes/2e/result.txt');
  const [, answers, expected, wrong] = access.match(/(\d+) answers, (\d+) expected, (\d+) wrong/)!;
  const visitors = access.split('[functions]')[1]!.trim().split('\n')[0]!.trim().split(/\s+/).length;

  const packs = ['js-dos/pkg/wdosbox.wasm.pack', 'checker/web_bg.wasm.pack', 'sccv/sccv.pack'].reduce((all, f) => all + readFileSync(join(REPO, 'apps/web/src/local', f)).length, 0);
  const speed = text('docs/spikes/practice.md').split('\n').filter((l) => /^\| (Chromium|Firefox|WebKit) \|/.test(l)).map((l) => Number(l.split('|')[3]!.replace(/\D/g, '')));
  const places = text('docs/spikes/2g.md').split('\n').filter((l) => /\| 143 \| 173 \| 128 \| 128 \|/.test(l)).map((l) => l.split('|').slice(2, 6).map(Number));

  const blind = text('spikes/2d/first-run/second-look.txt').split('\n').filter((l) => l.includes("'landed'"));
  const later = ['v4', 'v4-repeat'].map((f) => text(`spikes/2d/tries/${f}.txt`).split('\n').filter((l) => /^signa .* landed /.test(l)));

  type Learned = { published: boolean; again: { passed: string }[]; firstTry: { published: boolean }; final: { saved: string; unseen: string } };
  const learned: Learned[] = json('docs/results/finder.json').product;
  const least = (of: (p: Learned) => string) => Math.min(...learned.map((p) => Number(/^(\d+) of \d+$/.exec(of(p))![1])));

  const sealed = (what: string) => text('docs/results/blind.md').split('\n').find((l) => l.startsWith(`| ${what} |`))!.split('|').slice(2, -1).map((x) => x.trim());

  const [easy, middle, hard] = ['Easy', 'Middle', 'Hard'].map((l) => row('docs/spikes/eye.md', l)) as [number[], number[], number[]];
  const screens = json('apps/web/test/look/frames/sccv.json').screens.length;

  return {
    save: { boxes: same, notSent: save.receipt.fields.filter((f) => f.asked === undefined && f.found && f.shown === f.found).length, oldRows: save.receipt.rowsBefore, newRows: save.receipt.rowsAfter - save.receipt.rowsBefore },
    programs: { programs: n.programs.length },
    unseen: { blind: blind.length, blindLanded: blind.filter((l) => l.includes("'landed': True")).length, copies: Math.max(...later.map((l) => l.length)), landed: Math.min(...later.map((l) => l.filter((x) => x.includes('landed YES')).length)) },
    learn: { programs: learned.filter((p) => p.published).length, tests: least((p) => p.final.saved), fresh: least((p) => p.final.unseen), firstTry: learned.filter((p) => p.firstTry.published).length, passed: least((p) => p.again.at(-1)!.passed) },
    sealed: { runs: sealed('Form written').length, forms: sealed('Form written').filter((x) => x !== 'no').length, boxes: Math.min(...sealed('Real boxes found').map(parseFloat)), falseYes: sealed('False yes').reduce((all, x) => all + Number(x), 0) },
    refuse: { accepted: /for id in \[(.*?)\]/.exec(text('crates/check/tests/real_saves.rs'))![1]!.split(',').length, bytes: Number(/\^= (\d)/.exec(text('crates/check/tests/real_saves.rs'))![1]) },
    plug: { kills: kills.length, points: points.size, each: Math.min(...points.values()), lost: sum('lost'), doubled: sum('doubled') },
    spec: { states: row('docs/spikes/2f.md', 'E, larger')[1]!, dropped: spec.length, loses: spec.filter((l) => /NeverLost|NoLoss/.test(l)).length, doubles: spec.filter((l) => /NeverDoubled/.test(l)).length, twoJobs: spec.filter((l) => /OneJobPerDraft/.test(l)).length, replacements: Number(large[1]), sales: Number(/\bSales = (\d+)/.exec(text('spec/Save.cfg'))![1]) },
    wake: { wakes: wakes.length, slowest: Math.max(...wakes.map((w: { s: number }) => w.s)), same: wakes.filter((w: Record<string, boolean>) => w.same_screen && w.same_box && w.key_lands).length },
    many: { asked: many.asked, running: many.running, lastReady: Math.round(many.all_up_s) },
    access: { answers: Number(answers), expected: Number(expected), wrong: Number(wrong), visitors },
    // The three big files are packed as they are sent. The emulator's script and our own code add about 0.04 MB.
    practice: { megabytes: Math.round((packs + 42_000) / 1e5) / 10, browsers: speed.length, saves: Number(/starts and (\d+) saves/.exec(text('docs/spikes/practice.md'))![1]), seconds: Math.max(...speed.map((ms) => Math.round(ms / 1000))) },
    checker: { calls: places[0]!.reduce((a, b) => a + b, 0), places: new Set(text('docs/spikes/2g.md').match(/Native Rust, (.*?) returned/)![1]!.split(/, | and /)).size + 1 },
    eye: { wrong: easy[2]! + middle[2]! + hard[2]!, screens, easy: easy[4]!, middle: middle[4]!, hard: hard[4]!, pictures: easy[0]! / 2000 / screens, levels: [easy, middle, hard].length },
  };
}

export function wrongCounts(n: Numbers): string[] {
  const again = counted(n);
  return done(n).flatMap((e) => {
    const now = again[e.id];
    if (!now) return [`${e.id}: nothing counts it again`];
    return [...new Set([...Object.keys(now), ...Object.keys(e.counts)])].filter((k) => now[k] !== e.counts[k]).map((k) => `${e.id}.${k}: the page has ${e.counts[k]}, the source has ${now[k]}`);
  });
}

/** Every number in the words of an entry is counted above or stands in a quoted line. */
export function looseNumbers(n: Numbers): string[] {
  return done(n).flatMap((e) => {
    const known = new Set([...Object.values(e.counts).map(String), ...[...e.sources, ...(e.more ?? [])].flatMap((s) => digits(s.text))]);
    return [e.asked, e.result, e.tries, e.not].flatMap(digits).filter((d) => !known.has(d)).map((d) => `${e.id}: ${d} has no source`);
  });
}

export function wrongPrograms(n: Numbers): string[] {
  return n.programs.flatMap((p) => {
    const at = `programs/${p.id}`;
    const now = { year: json(`${at}/manifest.json`).year, boxes: json(`${at}/form.json`).fields.length, corrections: json(`${at}/corrections.json`).corrections.length };
    return (Object.keys(now) as (keyof typeof now)[]).filter((k) => now[k] !== p[k]).map((k) => `${p.id}.${k}: the page has ${p[k]}, the source has ${now[k]}`);
  });
}

/** The old sentence is gone from its file and the new one stands there. The list of corrections itself holds both, so it is left out. */
export function wrongCorrections(n: Numbers): string[] {
  return n.corrected.flatMap(({ file, before, now }) => {
    const { corrected: _, ...rest } = n;
    const words = file === 'docs/proof/numbers.json' ? done(rest as Numbers).flatMap((e) => [e.asked, e.result, e.not]).join('\n') : text(file);
    return [...(words.includes(before) ? [`${file} still says "${before}"`] : []), ...(words.includes(now) ? [] : [`${file} does not say "${now}"`])];
  });
}

/** A number in the words about a program stands in the line they come from. */
export const looseTroubles = (n: Numbers) => troubles(n).flatMap((t) => digits(t.text).filter((d) => !digits(t.source.text).includes(d)).map((d) => `"${t.text}": ${d} has no source`));

/** Each answer of the contract is recorded as an example. Has that example a receipt, and has it a reason? */
export function wrongReceipts(n: Numbers): string[] {
  return n.receipts.flatMap(({ id, state, receipt, kept }) => {
    if (!state) return [];
    const { value } = json(`packages/contract/recorded/events/job-${state.replace('_', '-')}.json`);
    const has = value.receipt ? 'Yes' : 'No';
    const reason = /^(The reason|Its own words)/.test(kept);
    return [...(value.state === state && has === receipt ? [] : [`${id}: the page says ${receipt}, the recorded answer says ${has}`]), ...(reason === !!value.reason ? [] : [`${id}: a reason is ${value.reason ? '' : 'not '}there`])];
  });
}

export const faults = (n: Numbers) => [...wrongLines(n), ...wrongCounts(n), ...looseNumbers(n), ...wrongPrograms(n), ...wrongCorrections(n), ...looseTroubles(n), ...wrongReceipts(n)];
