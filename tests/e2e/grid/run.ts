import { isDeepStrictEqual } from 'node:util';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, renameSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { JobAnswer, JobState, LiveEvent, WakeAnswer } from '@1994/contract';
import { pressKeys, take } from './keyboard.ts';
import { manifest } from './manifest.ts';
import { door, doors, cuts, power } from './gate.ts';
import { audit, listen, openProof, requestedError } from './audit.ts';

export const languages = 'en pt-BR es fr de it nl pl cs hu tr el ru uk bg sr he ar fa hi'.split(' ');
const views = [
  ...[390, 320, 360, 768, 1100, 1440, 844].map(width => ({ width, height: width === 844 ? 390 : 844, seated: false })),
  { width: 768, height: 568, seated: false },
  { width: 1100, height: 480, seated: false },
  { width: 1440, height: 844, seated: true },
];
export const variants = views.flatMap(view => [false, true].flatMap(reduce => [false, true].flatMap(forced =>
  [100, 200].map(scale => ({ ...view, visualHeight: view.height, reduce, forced, scale })))));
variants.push({ ...variants[0]!, visualHeight: 490 });
for (const visualHeight of [140, 160]) variants.push({ ...variants[48]!, visualHeight });
export function forState(state: string) {
  const shop = !['learn', 'proof'].includes(state);
  return variants.filter(v => (!v.seated || shop) && (v.visualHeight === v.height || state === 'idle'))
    .map(v => shop && v.width >= 1100 && (v.height === 480 || state === 'keyboard_mine') ? { ...v, seated: true } : v);
}
const baseURL = 'https://localhost:' + (process.env.PORT ?? 4194);
const out = process.env.GRID ?? '/tmp/grid';

// The edit has its own job. Finish the add snapshots before opening it.
const jobs = ['idle', ...JobState.options.filter(key => key !== 'conflict'), 'keyboard_taken', 'line_paused', 'stop_asked', 'stopped', 'starting', 'conflict'];
const groups = { jobs, learn: ['learn'], proof: ['proof'] };
type Group = keyof typeof groups;
const initialPlans = languages.flatMap(lang => (Object.keys(groups) as Group[])
  .filter(group => group !== 'proof' || lang === 'en').map(group => ({ lang, group, states: groups[group] })));

export const plans = [...initialPlans, ...languages.flatMap(lang => [
  { lang, group: 'doors', states: doors }, { lang, group: 'cuts', states: cuts },
]), ...languages.map(lang => ({ lang, group: 'boxes',
  states: ['box_started', 'box_matched', 'box_changed', 'box_failed', 'keyboard_mine',
    ...WakeAnswer.shape.state.options.map(state => 'wake_' + state)] }))];

type Job = Extract<LiveEvent, { t: 'job' }> & { state: 'saved' };
type Wire = Window & { live: WebSocket; seq: number; saved: Job };
const current = new WeakMap<Page, JobAnswer>();
export async function enter(page: Page) {
  // A snapshot cannot prove a save. Answer the matching read with the same
  // version and the stand-in's original receipt, only for the replayed job.
  await page.route('**/rpc/read_job', async route => {
    const answer = current.get(page);
    if (!answer || route.request().postDataJSON().job_id !== answer.id) return route.fallback();
    await route.fulfill({ json: answer });
  });
  // Keep the server's real checked receipt. Replay independent snapshots of the same
  // submission on its live socket, so even short states last through an axe scan.
  await page.addInitScript(() => {
    const wire = window as unknown as Wire;
    window.WebSocket = class extends WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        wire.live = this;
        wire.seq = 0;
        this.addEventListener('message', event => {
          const msg = JSON.parse(event.data);
          if (event.isTrusted && msg.seq <= wire.seq) {
            event.stopImmediatePropagation();
            this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ ...msg, seq: wire.seq + 1 }) }));
            return;
          }
          wire.seq = msg.seq;
          if (msg.t === 'job' && msg.state === 'saved') wire.saved = msg;
        });
      }
    };
  });
  await page.goto('/');
  await page.locator('.ph').waitFor();
  await page.waitForFunction(() => (window as unknown as Wire).seq > 0);
  await page.waitForFunction(() => (window as unknown as Wire).seq > 3);
  await page.locator('.answer[data-key=typing],.answer[data-key=checking]').waitFor();
  await page.request.post('/control', { data: { set: { hold: false } } });
  await page.locator('.answer[data-key=saved] .ph-main').click();
  for (const [key, value] of Object.entries({ name: 'Silva', postcode: '50010000', state: 'PE' }))
    await page.locator('input[name=' + key + ']').fill(value);
}

const versions = new WeakMap<Page, number>();
export async function snapshot(page: Page, state: string) {
  if (state === 'conflict') {
    await page.setViewportSize({ width: 390, height: 844 });
    await snapshot(page, 'saved');
    await page.locator('.answer[data-key=saved] .ph-main').click();
    await page.locator('.ph-more').click();
    await page.locator('.extras button.tool').last().click();
    const search = page.locator('.find input');
    await search.fill('sample');
    await search.press('Enter');
    const record = page.locator('.found button').first();
    const key = await record.locator('small bdi').innerText();
    await record.click();
    const address = page.locator('input[name=address]');
    await address.waitFor();
    await page.request.post('/control', { data: { act: 'change', key } });
    await address.fill('9 Rua Nova');
    await page.locator('.ph-foot > .ph-main').click();
    await page.locator('.answer[data-key=conflict]').waitFor();
    return state;
  }
  const version = (versions.get(page) ?? 100) + 1;
  versions.set(page, version);
  const { saved, seq } = await page.evaluate(() => {
    const { saved, seq } = window as unknown as Wire;
    return { saved, seq };
  });
  const { shopId, fence, headRev, id, kind, receipt } = saved;
  const power = ['stop_asked','stopped','starting'].includes(state) ? state : 'on';
  const job = state.startsWith('box_') ? 'typing' : JobState.safeParse(state).data ?? 'waiting';
  const events = [LiveEvent.parse({
    t: 'snapshot', shopId, fence, headRev, rightsVersion: 1, seq: seq + 1, eventNo: version, power,
    paused: state === 'line_paused', jobs: [{ id, kind, state: job, stateVersion: version,
      queuePosition: job === 'waiting' ? 1 : undefined, receipt: job === 'saved' ? receipt : undefined,
      reason: job === 'refused' ? 'CODIGO JA CADASTRADO' : undefined }],
  })];
  const picture = events[0]!;
  if (picture.t !== 'snapshot') throw Error('Expected a snapshot');
  current.set(page, JobAnswer.parse({ shopId, rightsVersion: picture.rightsVersion, ...picture.jobs[0] }));
  events.push(LiveEvent.parse({ t: 'keyboard', shopId, fence, seq: seq + 2, mine: false,
    ...(state === 'keyboard_taken' ? { holder: 'person', until: new Date(Date.now() + 60000).toISOString() } : { holder: 'driver' }) }));
  if (state.startsWith('box_')) events.push(LiveEvent.parse({
    t: 'box', shopId, fence, seq: seq + 3, jobId: id, key: 'postcode', phase: state.slice(4),
  }));
  await page.evaluate(events => {
    const wire = window as unknown as Wire;
    for (const event of events) wire.live.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(event) }));
  }, events);
  if (state.startsWith('box_')) {
    await page.locator('.row[data-field=postcode][data-phase=' + state.slice(4) + ']').waitFor();
    return 'typing';
  }
  if (state === 'keyboard_mine') {
    const lang = await page.evaluate(() => document.documentElement.lang);
    await take(page, lang);
    await pressKeys(page, lang);
    return 'keyboard_taken';
  }
  if (state === 'checking') return 'refreshing';
  return power === 'starting' ? 'machine_starting' : power !== 'on' ? 'power_cut' : state;
}

// A replay of the same entry is a reconnect. Each variant needs its own
// submission and checked receipt before we can replay other outcomes.
export async function arrive(page: Page, state: string, scale: number) {
  await snapshot(page, 'saved');
  await page.locator('.answer[data-key=saved] .ph-main').click();
  await page.evaluate(async scale => {
    document.documentElement.style.fontSize = scale === 200 ? '200%' : '';
    dispatchEvent(new Event('resize'));
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  }, scale);
  const previous = await page.evaluate(() => (window as unknown as Wire).saved.id);
  for (const [key, value] of Object.entries({ name: 'Silva ' + versions.get(page), postcode: '50010000', state: 'PE' }))
    await page.locator('input[name=' + key + ']').fill(value);
  await page.locator('.ph-foot > .ph-main').click();
  await page.locator('.answer[data-key=saved]').waitFor();
  if (previous === await page.evaluate(() => (window as unknown as Wire).saved.id)) throw Error('Repeated entry');
  if (state !== 'saved') {
    await snapshot(page, 'checking');
    await page.locator('.answer[data-key=refreshing]').waitFor();
    await snapshot(page, state);
    await page.locator('.answer[data-key=' + state + ']').waitFor();
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
}

async function run(index: number) {
  const { lang, group, states } = plans[index]!;
  const { build, run } = manifest(out);
  const file = out + '/' + index + '.jsonl';
  if (existsSync(file)) throw Error('Already completed shard ' + index);
  const part = file + '.' + randomUUID() + '.part';
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  const context = await browser.newContext({ baseURL, locale: lang, ignoreHTTPSErrors: true,
    viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "Accept-Encoding": "identity", 'x-world': randomUUID() } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = listen(page);
  try {
    await context.request.post('/control', { data: { set: { letter: 8, start: 0, hold: ['jobs', 'cuts', 'boxes'].includes(group) } } });
    const cut = group === 'cuts' ? await power(page) : undefined;
    if (group === 'jobs' || group === 'boxes' || cut) await enter(page);
    else if (group === 'learn') {
      await page.goto('/learn/');
      await page.locator('main[data-now=running] .state button').click();
      await page.locator('main[data-now=paused]').waitFor();
    } else if (group === 'proof') {
      await openProof(page);
    }
    for (const [i,state] of states.entries()) {
      console.warn(index, lang, state, new Date().toISOString());
      if (cut) await cut(state);
      if (group === 'doors') {
        errors.length = 0;
        await door(page, state);
      }
      if (state.startsWith('wake_')) {
        errors.length = 0;
        await page.unroute('**/gate/wake');
        const json = WakeAnswer.parse({ state: state.slice(5) });
        await page.route('**/gate/wake', route => route.fulfill({ status: 202, json }));
        const received = page.waitForResponse('**/gate/wake');
        await page.reload();
        await received;
        await page.locator('.ph').waitFor();
        await page.waitForFunction(() => (window as unknown as Wire).seq > 0);
      } else if ((group === 'jobs' && i) || group === 'boxes') {
        if (i === (group === 'jobs' ? 1 : 0)) {
          await page.setViewportSize({ width: 390, height: 844 });
          await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
          await page.locator('.ph-main').click();
          await page.locator('.answer[data-key=saved]').waitFor();
        }
        // The previous state finishes standing in the room. The visitor's
        // controls live on the phone or seated desktop, never in that room.
        if (state === 'keyboard_mine') await page.setViewportSize({ width: 390, height: 844 });
        const key = await snapshot(page, state);
        await page.locator('.answer[data-key=' + key + ']').waitFor();
      }
      for (const [v, variant] of forState(state).entries()) {
        const { width, height, visualHeight, scale, reduce, forced, seated } = variant;
        const keyboard = visualHeight < height;
        if (v % 8 === 0 || keyboard) await page.setViewportSize({ width, height });
        // On entering the wide room React briefly renders the still header
        // while the room module loads. Wait for the real controls, even if
        // this is the first wide variant of a new visit.
        const sit = seated && height !== 480 && (state !== 'keyboard_mine' || width === 1100);
        if (v % 8 === 0 && width >= 1100 && height !== 480 && (!seated || sit) && group !== 'learn' && group !== 'proof')
          await page.locator('.desk[data-layout=room] .room-place:not(header)').first().waitFor();
        if (v % 2 === 0 || keyboard) await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference', forcedColors: forced ? 'active' : 'none' });
        if (seated && v % 8 === 0) {
          // Standing up gives the keyboard away. Stay seated through the
          // wide variants of a lease, until all its controls have been tested.
          if (sit) await page.locator('[data-tape=sit]').click();
          await page.locator('.desk[data-layout=flat]:not(:has(.room-place:not([data-away]))) .program-glass').waitFor();
          await page.waitForFunction(() => {
            const office = document.querySelector('.office');
            return office && getComputedStyle(office).opacity === '1';
          });
        }
        if (keyboard) {
          await page.locator('input[name=state]').focus();
          await page.evaluate(h => {
            Object.defineProperty(visualViewport!, 'height', { configurable: true, value: h });
            visualViewport!.dispatchEvent(new Event('resize'));
          }, visualHeight);
        }
        if (['saved', 'refused', 'unsure'].includes(state)) await arrive(page, state, scale);
        const stats = { stops: 0, desktop: 0 };
        const faults = await audit(page, lang, scale, state, stats);
        if (faults.includes('keyboard missing controls')) throw Error('Missing own keyboard at ' + v);
        if (state === 'no_screen') {
          if (seated) {
            const fits = await page.locator('.program-glass .old-card').evaluateAll(cards =>
              cards.some(c => c.clientHeight > 0 && c.clientHeight >= c.scrollHeight && c.querySelectorAll('li').length === 2));
            if (!fits) faults.push('steps collapsed');
          }
          if (await page.locator('.wake:visible').count()) faults.push('wake after no_screen snapshot');
          const steps = await page.locator('.old-card:visible').evaluateAll(cards => cards.length && cards.every(c =>
            [...c.querySelectorAll('li')].map(li => Number(li.hasAttribute('data-done'))).join('') === '11'));
          if (!steps) faults.push('steps not confirmed');
          if (await page.locator('.crt canvas:visible,.crt-words:not(:empty)').count()) faults.push('picture on no_screen');
        }
        if (state === 'saved' && v < 2) await page.screenshot({ path: out + '/' + lang + scale + '.png' });
        const observed = await page.evaluate(() => ({
          lang: document.documentElement.lang,
          build: document.querySelector<HTMLMetaElement>('meta[name=commit]')?.content,
          variant: { width: innerWidth, height: innerHeight, visualHeight: visualViewport!.height,
            seated: !!document.querySelector('.desk[data-layout=flat]'),
            scale: parseFloat(getComputedStyle(document.documentElement).fontSize) * 100 / 16,
            reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
            forced: matchMedia('(forced-colors: active)').matches },
          active: document.activeElement?.getAttribute('name'),
        }));
        if (observed.build !== build || !isDeepStrictEqual(variant, observed.variant) || observed.lang !== lang)
          throw Error('Unexpected page ' + JSON.stringify({ lang, variant, observed }));
        if (keyboard && observed.active !== 'state') faults.push('focus lost');
        appendFileSync(part, JSON.stringify({ run, build, ...stats, shard: index, group, lang: observed.lang,
          variant: observed.variant, state, v, faults, errors: [...new Set(errors)].filter(message => !requestedError(message, state)) }) + '\n');
        if (seated && width === 1440 && variants[v]!.seated && v % 8 === 7) {
          await page.locator('.bar-stand').click();
          await page.locator('.desk[data-layout=room] .phone-slot:not([data-rides])').waitFor();
        }
        if (keyboard) await page.evaluate(() => {
          Reflect.deleteProperty(visualViewport!, 'height');
          visualViewport!.dispatchEvent(new Event('resize'));
        });
      }
    }
    renameSync(part, file);
  } catch (e) { console.error(index, lang, group); throw e; } finally {
    await context.request.post('/control', { data: { set: { hold: false } } });
    await browser.close();
  }
}

if (import.meta.main) {
  if (process.argv[2] === 'list') process.stdout.write([...plans.keys()].join('\n') + '\n');
  else for (const arg of process.argv.slice(2)) await run(Number(arg));
}
