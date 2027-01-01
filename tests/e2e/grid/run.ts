import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { JobState, LiveEvent, WakeAnswer } from '@1994/contract';
import { door, doors, cuts, power } from './gate.ts';
import { audit, listen, openProof, requestedError } from './audit.ts';

export const languages = 'en pt-BR es fr de it nl pl cs hu tr el ru uk bg sr he ar fa hi'.split(' ');
const widths = [390, 320, 360, 768, 1100, 1440];
export const variants = widths.flatMap(width => [false, true].flatMap(reduce => [false, true].flatMap(forced =>
  [100, 200].map(scale => ({ width, reduce, forced, scale })))));
const baseURL = 'https://localhost:' + (process.env.PORT ?? 4194);
const out = process.env.GRID ?? '/tmp/grid';
mkdirSync(out, { recursive: true });
const jobs = ['idle', ...JobState.options, 'keyboard_taken', 'line_paused', 'stop_asked', 'stopped', 'starting'];
const groups = { jobs, learn: ['learn'], proof: ['proof'] };
type Group = keyof typeof groups;
const initialPlans = languages.flatMap(lang => (Object.keys(groups) as Group[])
  .filter(group => group !== 'proof' || lang === 'en').map(group => ({ lang, group, states: groups[group] })));

export const plans = [...initialPlans, ...languages.flatMap(lang => [
  { lang, group: 'doors', states: doors }, { lang, group: 'cuts', states: cuts },
]), ...languages.map(lang => ({ lang, group: 'boxes',
  states: ['box_started', 'box_matched', 'box_changed', 'box_failed', 'keyboard_mine',
    ...WakeAnswer.shape.state.options.map(state => 'wake_' + state)] }))];

type Job = Extract<LiveEvent, { t: 'job'; state: 'saved' }>;
type Wire = Window & { live: WebSocket; seq: number; saved: Job };
async function enter(page: Page) {
  // Keep the server's real checked receipt. Replay independent snapshots of the same
  // submission on its live socket, so even short states last through an axe scan.
  await page.addInitScript(() => {
    const wire = window as unknown as Wire;
    window.WebSocket = class extends WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        wire.live = this;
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

async function snapshot(page: Page, state: string, version: number) {
  const { saved, seq } = await page.evaluate(() => {
    const { saved, seq } = window as unknown as Wire;
    return { saved, seq };
  });
  const { shopId, fence, headRev, id, kind, receipt } = saved;
  const power = ['stop_asked','stopped','starting'].includes(state) ? state : 'on';
  const job = state.startsWith('box_') ? 'typing' : JobState.safeParse(state).data ?? 'waiting';
  const events = [LiveEvent.parse({
    t: 'snapshot', shopId, fence, headRev, seq: seq + 1, eventNo: version, power,
    paused: state === 'line_paused', jobs: [{ id, kind, state: job, stateVersion: version,
      queuePosition: job === 'waiting' ? 1 : undefined, receipt: job === 'saved' ? receipt : undefined,
      reason: job === 'refused' ? 'CODIGO JA CADASTRADO' : undefined }],
  })];
  events.push(LiveEvent.parse({ t: 'keyboard', shopId, fence, seq: seq + 2, mine: false,
    ...(state === 'keyboard_taken' ? { holder: 'person', until: new Date(Date.now() + 60000).toISOString() } : { holder: 'driver' }) }));
  if (state.startsWith('box_')) events.push(LiveEvent.parse({
    t: 'box', shopId, fence, seq: seq + 3, jobId: id, key: 'postcode', phase: state.slice(4),
  }));
  if (state === 'keyboard_mine') events.push(LiveEvent.parse({
    t: 'keyboard', shopId, fence, seq: seq + 3, holder: 'person', mine: true, jobId: id, lease: 1,
    until: new Date(Date.now() + 60000).toISOString(),
  }));
  await page.evaluate(events => {
    const wire = window as unknown as Wire;
    for (const event of events) wire.live.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(event) }));
  }, events);
  if (state.startsWith('box_')) {
    await page.locator('.row[data-field=postcode][data-phase=' + state.slice(4) + ']').waitFor();
    return 'typing';
  }
  if (state === 'keyboard_mine') return 'keyboard_taken';
  return power === 'starting' ? 'machine_starting' : power !== 'on' ? 'power_cut' : state;
}

async function run(index: number) {
  const { lang, group, states } = plans[index]!;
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
        const key = await snapshot(page, state, 100 + i);
        await page.locator('.answer[data-key=' + key + ']').waitFor();
      }
      for (const [v, variant] of variants.entries()) {
        const { width, scale, reduce, forced } = variant;
        if (v % 8 === 0) await page.setViewportSize({ width, height: 844 });
        // On entering the wide room React briefly renders the still header
        // while the room module loads. Wait for the real controls, even if
        // this is the first wide variant of a new visit.
        if (v % 8 === 0 && width >= 1100 && group !== 'learn' && group !== 'proof')
          await page.locator('.desk[data-layout=room] .room-place:not(header)').first().waitFor();
        if (v % 2 === 0) await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference', forcedColors: forced ? 'active' : 'none' });
        const faults = await audit(page, lang, scale, state);
        if (state === 'no_screen') {
          if (await page.locator('.wake:visible').count()) faults.push('wake after no_screen snapshot');
          if (!await page.locator('.old-card li[data-done]:visible').count()) faults.push('steps missing');
          if (await page.locator('.crt canvas:visible,.crt-words:not(:empty)').count()) faults.push('picture on no_screen');
        }
        if (state === 'saved' && v < 2) await page.screenshot({ path: out + '/' + lang + scale + '.png' });
        appendFileSync(out + '/' + index + '.jsonl', JSON.stringify({ state, v, faults, errors: [...new Set(errors)].filter(message => !requestedError(message, state)) }) + '\n');
      }
    }
  } catch (e) { console.error(index, lang, group); throw e; } finally {
    await context.request.post('/control', { data: { set: { hold: false } } });
    await browser.close();
  }
}

if (import.meta.main) {
  if (process.argv[2] === 'list') process.stdout.write([...plans.keys()].join('\n') + '\n');
  else for (const arg of process.argv.slice(2)) await run(Number(arg));
}
