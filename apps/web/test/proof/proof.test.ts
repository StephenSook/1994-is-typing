// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { JobState } from '@1994/contract';
import { build } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';
import { proofHtml } from '../../src/proof/build.ts';
import { type Numbers, readNumbers, REPO } from '../../src/proof/numbers.ts';
import { readSave } from '../../src/proof/save.ts';
import { dots, dotsOf, png } from './screen.ts';
import { contrast, readTokens } from '../look/read-tokens.ts';
import { digits, done, faults } from './checks.ts';

const WEB = join(import.meta.dirname, '../..');
const PICTURE = join(WEB, 'src/proof/old-screen.png');
const numbers = readNumbers();
const plain = (html: string) => html.replace(/<wbr\/?>|<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').replace(/\s+/g, ' ');
const squeeze = (words: string) => words.replace(/\s+/g, '');

/** A copy with one commit cannot answer. On a stranger's computer that part is left out, on our own runner it is a fault. */
function shallow(git: (...a: string[]) => string) {
  const one = git('rev-parse', '--is-shallow-repository').trim() === 'true';
  if (one && process.env.CI) throw Error('This test needs the whole history: fetch-depth 0 in ci.yml');
  return one;
}

describe('the numbers', () => {
  it('every_number_is_in_its_source', () => {
    expect(done(numbers).length).toBeGreaterThanOrEqual(10);
    expect(faults(numbers)).toEqual([]);
  });

  // Each of these is one lie. The check must find it.
  const entry = (n: Numbers, id: string) => done(n).find((e) => e.id === id)!;
  const lies: [string, (n: Numbers) => void, RegExp][] = [
    ['a result that is one too high', (n) => { entry(n, 'plug').result = entry(n, 'plug').result.replace('110 tries', '111 tries'); }, /111 has no source/],
    ['a count that is one too high', (n) => { entry(n, 'wake').counts.wakes = 21; }, /wake\.wakes: the page has 21, the source has 20/],
    ['a line that says something else', (n) => { entry(n, 'eye').sources[0]!.line += 1; }, /eye\.md:20 does not say/],
    ['a quote nobody wrote', (n) => { entry(n, 'access').sources[0]!.text = '311 answers'; }, /nowhere in that file/],
    ['a wrong year', (n) => { n.programs[3]!.year = 1994; }, /dhpos\.year: the page has 1994, the source has 2001/],
    ['a wrong day', (n) => { const { when } = entry(n, 'wake'); if ('text' in when) when.text = 'Measured on December 29, 2026'; }, /nowhere in that file/],
    ['a correction whose old sentence still stands', (n) => { n.corrected[1]!.before = entry(n, 'plug').result; }, /still says "0 entries lost/],
    ['a correction that nobody made', (n) => { n.corrected[0]!.now = 'one awake machine is free'; }, /2b\.md does not say "one awake machine is free"/],
    ['a number of a program that its line does not have', (n) => { const row = n.troubles[1]!.wrong[0]!; row.text = row.text.replace('22', '21'); }, /21 has no source/],
    ['a trouble that nobody wrote down', (n) => { n.troubles[2]!.untried[0]!.source.text = 'we opened that rental again'; }, /nowhere in that file/],
    ['a refusal that is said to leave a receipt', (n) => { n.receipts.find((r) => r.id === 'refused')!.receipt = 'Yes'; }, /refused: the page says Yes, the recorded answer says No/],
    ['a reason that is not kept', (n) => { n.receipts.find((r) => r.id === 'dropped')!.kept = 'The reason'; }, /dropped: a reason is not there/],
  ];
  it.each(lies)('finds %s', (_, lie, words) => {
    const n = structuredClone(numbers);
    lie(n);
    expect(faults(n).join('\n')).toMatch(words);
  });

  it('a day taken from a commit is the day of that commit', () => {
    const git = (...a: string[]) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8' }).trim();
    const days = done(numbers).flatMap((e) => ('commit' in e.when ? [e.when] : []));
    expect(days.length).toBeGreaterThan(0);
    if (shallow(git)) return;
    for (const { date, commit, file } of days) {
      expect(git('log', '-1', '--format=%ad', '--date=format:%b %d, %Y', commit), file).toBe(date);
      expect(git('show', '--name-only', '--format=', commit).split('\n'), commit).toContain(file);
    }
  });

  it('each corrected sentence stood in its file before that commit, and not after it', () => {
    const git = (...a: string[]) => execFileSync('git', a, { cwd: REPO, encoding: 'utf8' });
    if (shallow(git)) return;
    for (const { date, commit, file, before, now } of numbers.corrected) {
      expect(git('log', '-1', '--format=%ad', '--date=format:%b %d, %Y', commit).trim(), commit).toBe(date);
      const [was, is] = [git('show', `${commit}^:${file}`), git('show', `${commit}:${file}`)];
      expect([was.includes(before), was.includes(now), is.includes(before), is.includes(now)], before).toEqual([true, false, false, true]);
    }
  });

  it('every answer of the contract that ends an entry is in the list of receipts', () => {
    const ends = JobState.options.filter((s) => !['waiting', 'typing', 'checking', 'undone'].includes(s));
    expect(numbers.receipts.flatMap((r) => r.state ?? []).sort()).toEqual([...ends].sort());
    expect(numbers.receipts.find((r) => r.id === 'undone')!.receipt).toBe('Not run yet');
  });

  it('nothing promises more than was tried', () => {
    const words = done(numbers).flatMap((e) => [e.result, e.not]).concat(numbers.limits.map((l) => l.text), numbers.troubles.flatMap((t) => [...t.wrong, ...t.untried].map((s) => s.text)), numbers.receipts.map((r) => r.kept)).join('\n');
    expect(words).not.toMatch(/\b(never|can't|cannot|impossible|always|guarantee\w*|proves?|perfect)\b/i);
  });

  it('every command on the page is in scripts/proof-run', () => {
    const script = readFileSync(join(REPO, 'scripts/proof-run'), 'utf8');
    for (const e of done(numbers)) expect(script, e.command).toMatch(new RegExp(`^  ${/^\.\/scripts\/proof-run ([a-z]+)/.exec(e.command)![1]}\\) `, 'm'));
  });
});

describe('the drawing', () => {
  it('the same letters are asked, shown and in the file', () => {
    const save = readSave(numbers);
    expect(save.marked.shown).toBe(save.marked.asked);
    expect(String.fromCharCode(...save.bytes)).toBe(save.marked.asked);
    const { row, col, length } = save.box;
    expect(String.fromCharCode(...save.screen.cells.subarray(row * 80 + col, row * 80 + col + length))).toBe(save.marked.asked);
  });
  it('the picture is the recorded screen, dot for dot', () => {
    const { screen } = readSave(numbers);
    if (process.env.DRAW) writeFileSync(PICTURE, png(screen)); // DRAW=1 makes the picture again
    expect(dotsOf(readFileSync(PICTURE)).equals(dots(screen))).toBe(true);
    const other = { ...screen, cells: screen.cells.slice() };
    other.cells[0] = 65;
    expect(dotsOf(png(other)).equals(dots(screen))).toBe(false);
  });
});

describe('the page', () => {
  let built = '';
  const assets = new Map<string, string | Uint8Array>();
  let files: string[] = [];
  beforeAll(async () => {
    const out = await build({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'error', build: { write: false } });
    const output = (Array.isArray(out) ? out : [out]).flatMap((o) => ('output' in o ? o.output : []));
    for (const item of output) if (item.type === 'asset') assets.set('/' + item.fileName, item.source);
    files = output.map((o) => o.fileName);
    built = String((output.find((o) => o.fileName === 'proof/index.html') as { source?: unknown } | undefined)?.source ?? '');
  }, 60_000);

  it('is finished HTML that needs no script', () => {
    expect(files).toContain('index.html');
    expect(built).toContain('<h1>Does it really work, and how do you know?</h1>');
    expect(built).not.toMatch(/<script|%PROOF%|%COMMIT%/);
    expect(built).toMatch(/<image href="\/assets\/old-screen-[^"]+\.png"/);
  });

  it('runs the built worker with only its local checker pack and no upload', async () => {
    expect(String(assets.get('/proof/cost.html'))).toContain('id="cost-form"');
    expect(String(assets.get('/proof/compare.html'))).toContain('id="before"');
    const worker = files.find(f => /compare\.worker-.*\.js$/.test(f))!;
    const pack = files.find(f => /web_bg\.wasm-.*\.pack$/.test(f))!;
    expect(worker).toBeDefined();
    expect(pack).toBeDefined();
    const requests: unknown[] = [];
    const replies: string[] = [];
    const self = {
      onmessage: async (_event: { data: File[] }) => {},
      postMessage: (reply: string) => replies.push(reply),
    };
    const fetch = (url: string, options: RequestInit) => {
      requests.push([url, options]);
      return new Response(Uint8Array.from(assets.get(url) as Uint8Array));
    };
    const code = assets.get('/' + worker)!;
    runInNewContext(typeof code === 'string' ? code : new TextDecoder().decode(code), {
      self, fetch, Blob, Response, DecompressionStream, URL, Request, TextDecoder, TextEncoder,
    });
    expect(requests).toEqual([]);
    const dbf = new File([readFileSync(join(REPO, 'programs/sccv/book/CVBCLIEN.DBF'))], 'local.dbf');
    await self.onmessage({ data: [dbf, dbf] });
    expect(requests).toEqual([['/' + pack, { credentials: 'omit', redirect: 'error' }]]);
    expect(replies).toEqual([expect.stringContaining('0 added, 0 changed, 0 deleted.')]);
  });

  it('shows every result with its limits, place, day, source and command', () => {
    const words = squeeze(plain(built));
    for (const e of done(numbers)) for (const part of [e.asked, e.result, e.not, e.tries, e.ran, e.when.date, e.command, e.needs, ...e.sources.map((s) => s.file)]) expect(words, e.id).toContain(squeeze(part));
    for (const e of done(numbers)) for (const s of [...e.sources, ...(e.more ?? [])]) expect(built, e.id).toMatch(new RegExp(`${s.file.replaceAll('.', '\\.')}(\\?plain=1)?#L${s.line}"`));
    for (const l of numbers.limits) expect(words).toContain(squeeze(l.text));
    for (const c of numbers.corrected) for (const part of [c.about, c.date, c.before, c.now]) expect(words).toContain(squeeze(part));
    for (const c of numbers.corrected) expect(built).toContain(`/commit/${c.commit}"`);
    for (const s of numbers.troubles.flatMap((t) => [...t.wrong, ...t.untried])) { expect(words).toContain(squeeze(s.text)); expect(built).toMatch(new RegExp(`${s.source.file.replaceAll('.', '\\.')}(\\?plain=1)?#L${s.source.line}"`)); }
    for (const r of numbers.receipts) for (const part of [r.what, r.receipt + r.kept]) expect(words).toContain(squeeze(part));
    const waiting = numbers.groups.flatMap((g) => g.entries).filter((e) => e.result === null);
    expect(waiting.length).toBeGreaterThan(0);
    expect(built.split('Not run yet.').length - 1).toBe(waiting.length);
  });

  it('has no number of its own', () => {
    const save = readSave(numbers);
    const known = new Set([...digits(plain(JSON.stringify(numbers)).replace(/[":,{}[\]]/g, ' $& ')), ...digits(JSON.stringify(numbers)), ...digits(JSON.stringify([save.fields, save.receipt, save.at]).replace(/[":,{}[\]]/g, ' ')), ...save.bytes.map((b) => b.toString(16)), ...digits(readFileSync(join(REPO, 'docs/proof/prices.json'), 'utf8').replace(/["$]/g, ' ')), '1994']);
    const loose = (html: string) => digits(plain(html.slice(html.indexOf('<body')))).filter((d) => !known.has(d));
    expect(loose(built)).toEqual([]);
    expect(loose(built.replace('110 tries', '117 tries'))).toEqual(['117']);
  });

  it('the text of the page is what the parts give', () => {
    expect(squeeze(plain(built))).toContain(squeeze(plain(proofHtml())).slice(0, 2000));
  });
});

describe('the look', () => {
  const css = readFileSync(join(WEB, 'src/proof/proof.css'), 'utf8');
  const looks = readTokens(readFileSync(join(WEB, 'src/look/tokens.css'), 'utf8'));
  it('dark has the colours of the shop theme with the lamp off', () => {
    const dark = css.slice(css.indexOf('prefers-color-scheme: dark'), css.indexOf('*, *::before'));
    const set = [...dark.matchAll(/--([a-z-]+): (#[0-9a-f]{6});/g)];
    const shop = looks.find((l) => l.name === 'shop, lamp off')!.colours;
    expect(set.map((m) => m[1])).toEqual(['paper', 'ink', 'ink-soft', 'line', 'head', 'ring']);
    for (const [, name, value] of set) expect(value, name).toBe(shop[name!]);
  });
  it('the marker is the phone\'s own yellow, and its letters can be read', () => {
    const [, marker] = /--marker: (#[0-9a-f]{6})/.exec(css)!;
    expect(readFileSync(join(WEB, 'src/phone/view/phone.css'), 'utf8')).toContain(`--link: ${marker}`);
    expect(contrast('#1c1e1b', marker)).toBeGreaterThan(7);
    expect(contrast(marker, '#aa0000')).toBeGreaterThan(3); // the frame around the name, on the old box
  });
});

describe('docs/JUDGE.md', () => {
  const judge = readFileSync(join(REPO, 'docs/JUDGE.md'), 'utf8');
  it('every link leads to a file', () => {
    const links = [...judge.matchAll(/\]\(([^)#]+)\)/g)].map((m) => m[1]!);
    expect(links.length).toBeGreaterThan(12);
    const site = 'https://preview-nbt4--1994-is-typing.amplify.app';
    for (const l of links.filter((l) => l !== site)) expect(existsSync(join(REPO, 'docs', l)), l).toBe(true);
  });
  it('every number is one of the page', () => {
    const steps = judge.replace(/^\d\. /gm, '').replace('60 seconds', '').replace('steps 1 to 3', '');
    const known = new Set([...digits(JSON.stringify(numbers).replace(/[":,{}[\]]/g, ' ')), '1994']);
    expect(digits(steps).filter((d) => !known.has(d))).toEqual([]);
  });
});
