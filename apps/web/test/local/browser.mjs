// The practice copy in real browsers, with the real program. Nothing here is recorded or played back.
//   pnpm --package=playwright@1.66.1 dlx -c 'PLAYWRIGHT_PACKAGE="$(dirname "$(command -v playwright)")/../playwright" pnpm exec node apps/web/test/local/browser.mjs'
// ONLY=name runs one test, ENGINES=chromium one browser. `measure` as the last word measures size and time instead.
/* eslint-disable no-console */
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const out = (process.env.PRACTICE_SITE = mkdtempSync(join(tmpdir(), 'practice-')));
await build({ configFile: fileURLToPath(new URL('./vite.config.ts', import.meta.url)), logLevel: 'error' });
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', txt: 'text/plain' };
// As strict as our site can be: only its own files, and WebAssembly. No eval, no blob.
const rules = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'";
const measuring = process.argv.at(-1) === 'measure';
/** In so many of the next workers js-dos gets no memory. A computer that did not start takes its worker with it, so each start has its own. */
let failing = 0;
const BROKEN = "WebAssembly.instantiate = () => Promise.reject(new RangeError('no memory for it'));\n";
/** An engine in place of js-dos that stops in its start, or that never says that it is ready. */
let engine;
const FAKE = { stops: "setTimeout(() => options.onAbort('out of memory'), 50)", silent: '0' };
const fake = (how) => `define([], () => async (options) => ({ callMain() { ${FAKE[how]}; }, messageHandler() {}, receive() {} }));`;
const server = createServer((req, res) => {
  const name = new URL(req.url, 'http://x').pathname;
  try {
    const file = readFileSync(join(out, name === '/' ? 'index.html' : name));
    const broken = failing > 0 && name.includes('pc.worker');
    if (broken) failing--;
    const body = broken ? BROKEN + file : engine && /wdosbox.*js$/.test(name) ? fake(engine) : file;
    res.writeHead(200, { ...(!measuring && { 'content-security-policy': rules, 'cache-control': 'no-store' }), 'content-type': TYPES[name.split('.').at(-1)] ?? (name === '/' ? 'text/html' : 'application/octet-stream') }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const site = `http://127.0.0.1:${server.address().port}/`;

const JOAO = { name: 'SAMPLE, João', address: 'Rua da Amostra 8', city: 'São Paulo', postcode: '13010-000', state: 'SP', phone: '0019 555-0101', rg: '', cic: '', birthday: '14/03/1961', group: 'N' };
const START_ROWS = 22;
const ENGINE = /wdosbox|sccv|web_bg|pc\.worker|\/load-/;

async function open(context, begin = true, pace = 0) {
  const page = await context.newPage();
  await page.goto(`${site}?plain`);
  if (begin) await page.evaluate((p) => window.begin(p), pace);
  return page;
}
const save = (page, values = JOAO) => page.evaluate((v) => window.practice.save(v), values).then((a) => { assert.ok(a.id, JSON.stringify(a)); return a.id; });
const reached = (page, id, states) => page.waitForFunction(([i, s]) => window.events.find((e) => e.t === 'job' && e.id === i && s.includes(e.state)), [id, states], { timeout: 60000, polling: 20 }).then((h) => h.jsonValue());
const DONE = ['saved', 'refused', 'set_aside', 'conflict', 'unsure'];
const kept = (page) => page.evaluate(() => ({ rows: window.practice.records().length, stored: [...window.practice.stored()], names: window.practice.records().map((r) => r.values.name) }));
/** Waits until the copy asks a person, the entry with this number, and says what was found. `after` = so many times it was typed by then. */
const asks = (page, id, after) => page.waitForFunction(([i, n]) => {
  const q = window.practice.question();
  const typings = window.events.filter((e) => e.t === 'job' && e.id === i && e.state === 'typing').length;
  return q?.id === i && typings >= n && { typings, usable: q.usable, kept: !!q.files, key: window.say(i).key };
}, [id, after], { timeout: 60000, polling: 20 }).then((h) => h.jsonValue());
const clean = async (page) => assert.deepEqual(await page.evaluate(() => window.wrong), [], 'every message keeps the contract');
/** What the browser's database itself holds, read without our code. */
const database = (page) => page.evaluate(() => new Promise((done, fail) => {
  const ask = indexedDB.open('1994:practice');
  ask.onerror = () => fail(ask.error);
  ask.onsuccess = () => {
    const tx = ask.result.transaction(['book', 'line']);
    const [head, line] = [tx.objectStore('book').get('head'), tx.objectStore('line').getAll()];
    tx.oncomplete = () => { ask.result.close(); done({ rev: head.result?.rev ?? 0, states: line.result.map((e) => e.view.state), receipts: line.result.filter((e) => e.view.receipt).length }); };
  };
}));

const tests = {
  async amplify_down_practice_works({ context }) {
    const asked = [];
    // Everything but the page's own files is gone: no door, no database, no machine.
    await context.route('**/*', (route) => { asked.push(route.request().url()); return route.request().url().startsWith(site) ? route.continue() : route.abort(); });
    const page = await context.newPage();
    await page.goto(site);
    const button = page.getByRole('button', { name: /^Start practice, \d(\.\d)? MB$/ });
    await button.waitFor();
    assert.deepEqual(asked.filter((u) => ENGINE.test(u)), [], 'nothing of the practice copy comes before the tap');
    await button.click();
    await page.getByText('Practice copy in your browser').first().waitFor();
    // One marked example goes in by itself. Then it is the visitor's turn.
    const answer = page.locator('.ph-foot');
    await answer.getByText('Saved in this browser').waitFor({ timeout: 60000 });
    await page.getByRole('button', { name: 'Your turn' }).click();
    await page.getByRole('button', { name: 'Use an example' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForFunction((n) => window.practice.records().length === n, START_ROWS + 2, { timeout: 60000 });
    await answer.getByText('Saved in this browser').waitFor();
    assert.equal(await page.getByText('Saved', { exact: true }).count(), 0, 'never plain Saved');
    assert.deepEqual((await kept(page)).names.slice(-2), ['SAMPLE, MARIA', 'SAMPLE, JOÃO']);
    await clean(page);
  },

  async reload_keeps_it({ context }) {
    const page = await open(context);
    const id = await save(page);
    assert.equal((await reached(page, id, DONE)).state, 'saved');
    const before = await page.evaluate(() => window.practice.files().map(([n, b]) => [n, [...b]]));
    await page.reload();
    await page.evaluate(() => window.begin(0));
    assert.deepEqual(await page.evaluate(() => window.practice.files().map(([n, b]) => [n, [...b]])), before, 'the same bytes');
    assert.equal(await page.evaluate((i) => window.say(i).key, id), 'saved_in_browser');
    // Nobody waits for the first one to finish: the second and third go into the same line.
    const ids = [await save(page, { ...JOAO, name: 'Second' }), await save(page, { ...JOAO, name: 'Third', birthday: '', phone: '' })];
    for (const i of ids) assert.equal((await reached(page, i, DONE)).state, 'saved');
    assert.deepEqual((await kept(page)).names.slice(-3), ['SAMPLE, JOÃO', 'SECOND', 'THIRD']);
    assert.equal((await database(page)).rev, 3);
    await clean(page);
  },

  async storage_full_is_not_saved({ context, engine }) {
    if (engine !== 'chromium') return 'only Chromium lets a test make the storage small';
    // An empty database already counts as 74 KB. So here there is room for an entry of the line, but not for the book of 40 KB.
    const page = await open(context, false);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Storage.overrideQuotaForOrigin', { origin: new URL(site).origin, quotaSize: 90000 });
    await page.evaluate(() => window.begin(0));
    const id = await save(page);
    const end = await reached(page, id, DONE);
    assert.deepEqual([end.state, end.reason], ['set_aside', 'storage_full']);
    assert.notEqual(await page.evaluate((i) => window.say(i).key, id), 'saved_in_browser');
    assert.deepEqual(await kept(page).then(({ rows, stored }) => [rows, stored]), [START_ROWS, []]);
    assert.deepEqual(await database(page).then(({ rev, receipts }) => [rev, receipts]), [0, 0]);
    await clean(page);
  },

  async no_room_at_all_says_so({ context, engine }) {
    if (engine !== 'chromium') return 'only Chromium lets a test make the storage small';
    const page = await open(context, false);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Storage.overrideQuotaForOrigin', { origin: new URL(site).origin, quotaSize: 50000 });
    assert.equal(await page.evaluate(() => window.begin(0).then(() => 'opened', window.whyNot)), 'full');
  },

  async cut_during_save({ context }) {
    const seen = new Set();
    // Closed at many moments, the last ones around the write itself. Each round starts from an empty browser.
    // On a slow computer all of them can fall before the write, so later moments follow until one falls after it.
    const cuts = [['typing', 0], ['typing', 150], ['checking', 0], ...Array.from({ length: 12 }, (_, i) => ['checking', 60 + 25 * i])];
    const later = [500, 1000, 2000, 4000];
    let done = 0;
    for (; cuts.length > 0; done++) {
      const [when, wait] = cuts.shift();
      let page = await open(context);
      const id = await save(page);
      await reached(page, id, [when]);
      await page.waitForTimeout(wait);
      await page.close();
      page = await open(context, false);
      const { rev, states, receipts } = await database(page);
      assert.equal(receipts, rev, 'a book without its receipt, or a receipt without its book');
      assert.equal(states[0] === 'saved', rev === 1);
      seen.add(rev);
      await page.evaluate(() => window.begin(0));
      if (rev === 0) {
        // Nobody can see any more what was on that computer. So nothing is typed before a person taps.
        assert.deepEqual(await asks(page, id, 0), { typings: 0, usable: false, kept: false, key: 'unsure' });
        await page.waitForTimeout(100);
        assert.equal((await kept(page)).rows, START_ROWS);
        await page.evaluate(() => window.practice.choose('last', window.practice.question().number));
        assert.equal((await reached(page, id, ['saved', 'set_aside', 'refused'])).state, 'saved', 'it is typed again into the old book');
      }
      assert.deepEqual(await kept(page), { rows: START_ROWS + 1, stored: [id], names: (await kept(page)).names }, 'once, not twice');
      await clean(page);
      await page.evaluate(() => window.practice.clear());
      await page.close();
      if (cuts.length === 0 && !seen.has(1) && later.length > 0) cuts.push(['checking', later.shift()]);
    }
    assert.deepEqual([...seen].sort(), [0, 1], 'the cuts must fall on both sides of the write');
    return `cut ${done} times`;
  },

  async pulled_plug_reads_the_disk({ context }) {
    // The page stays, only the old computer loses its power. Its disk can still be read, and it holds nothing but our work. So nobody is asked.
    const page = await open(context, true, 25);
    for (const [when, wait] of [['typing', 0], ['typing', 700], ['checking', 0], ['checking', 30]]) {
      const id = await save(page, { ...JOAO, name: `Cut ${when} ${wait}` });
      await reached(page, id, [when]);
      await page.waitForTimeout(wait);
      await page.evaluate(() => window.practice.cut());
      assert.equal((await reached(page, id, DONE)).state, 'saved', `${when} ${wait}`);
    }
    assert.deepEqual((await kept(page)).names.slice(START_ROWS), ['CUT TYPING 0', 'CUT TYPING 700', 'CUT CHECKING 0', 'CUT CHECKING 30'], 'each once, not twice');
    await clean(page);
  },

  async failing_start_is_said({ context }) {
    try {
      // js-dos gets no memory. Without a word from the worker the page would wait three minutes.
      failing = Infinity;
      const page = await context.newPage();
      await page.goto(site);
      await page.getByRole('button', { name: /^Start practice/ }).click();
      await page.getByText('The practice copy did not start').first().waitFor({ timeout: 20000 });
      // The next tap finds a healthy computer.
      failing = 0;
      await page.getByRole('button', { name: 'Try again' }).click();
      await page.locator('.ph-foot').getByText('Saved in this browser').waitFor({ timeout: 60000 });

      // After the plug the same start fails once. The entry waits, and then it goes on.
      const id = await save(page, { ...JOAO, name: 'After the plug' });
      await reached(page, id, ['typing']);
      failing = 1;
      await page.evaluate(() => void window.practice.cut());
      assert.equal((await reached(page, id, DONE)).state, 'saved');
      await clean(page);
      const last = (await kept(page)).names.at(-1);
      assert.equal(last, 'AFTER THE PLUG');
    } finally { failing = 0; }
  },

  async a_start_that_ends_badly_leaves_nothing({ context }) {
    // js-dos stops, or is silent for half a minute. Then its worker is gone, the lock is free, and the next start is a healthy one.
    try {
      for (const how of ['stops', 'silent']) {
        const page = await open(context, false);
        engine = how;
        const start = Date.now();
        assert.equal(await page.evaluate(() => window.begin(0).then(() => 'opened', window.whyNot)), 'broken', how);
        assert.ok(Date.now() - start < 45000, how);
        // Firefox tells of the end of a worker a moment later.
        for (let i = 0; i < 40 && page.workers().length; i++) await page.waitForTimeout(50);
        assert.equal(page.workers().length, 0, `${how}: no old computer is left`);
        assert.deepEqual(await page.evaluate(() => navigator.locks.query().then((l) => l.held.map((x) => x.name))), [], how);
        engine = undefined;
        assert.equal(await page.evaluate(() => window.begin(0).then(() => 'opened', window.whyNot)), 'opened', how);
        await page.close();
      }
    } finally { engine = undefined; }
  },

  async practice_never_sends({ context }) {
    const page = await open(context);
    const sent = [];
    context.on('request', (r) => sent.push(`${r.method()} ${r.url()}`));
    page.on('websocket', (w) => sent.push(`socket ${w.url()}`));
    await page.evaluate(() => fetch('/control')); // the ear must hear something first
    assert.equal(sent.length, 1);
    await page.route('**/*', (route) => route.abort());
    assert.equal((await reached(page, await save(page), DONE)).state, 'saved');
    assert.deepEqual(sent.slice(1), [], 'not one request, so it also works when our site is gone');
  },

  async wrong_book_is_refused({ context }) {
    const page = await open(context);
    // A computer that gives back a wrong file, a Z in a name, and the same wrong file each time it is asked. at = place in the new customer's row, or in the first customer's.
    const bend = (at) => page.evaluate((place) => {
      const old = Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'data');
      window.unbend = () => Object.defineProperty(MessageEvent.prototype, 'data', old);
      window.bent = 0;
      Object.defineProperty(MessageEvent.prototype, 'data', { ...old, get() {
        const d = old.get.call(this);
        const file = d?.t === 'done' && Array.isArray(d.result) && d.result.find(([n]) => n === 'CVBCLIEN.DBF')?.[1];
        if (file && !this.bent) { this.bent = true; window.bent++; const head = file[8] | (file[9] << 8); const row = file[10] | (file[11] << 8); const n = file[4] | (file[5] << 8); file[head + (place === 'new' ? n - 1 : 0) * row + 8] = 90; }
        return d;
      } });
    }, at);
    for (const at of ['new', 'old']) {
      await bend(at);
      const was = await database(page);
      const id = await save(page);
      // Nobody can say who wrote that byte. So the copy asks, each time, and a person who takes the last good book gets it typed again.
      for (const times of [1, 2]) {
        assert.deepEqual(await asks(page, id, times), { typings: times, usable: true, kept: true, key: 'unsure' }, `a wrong byte in the ${at} row`);
        assert.ok(await page.evaluate(() => window.bent) >= times, 'the test must really change the file');
        assert.deepEqual(await database(page).then(({ rev, receipts }) => [rev, receipts]), [was.rev, was.receipts]);
        if (times === 2) await page.evaluate(() => window.unbend());
        await page.evaluate(() => window.practice.choose('last', window.practice.question().number));
      }
      await page.waitForFunction((i) => window.practice.stored().has(i), id, { timeout: 60000 });
      assert.equal((await database(page)).rev, was.rev + 1);
    }
    assert.equal((await reached(page, await save(page), DONE)).state, 'saved', 'an honest computer still saves');
    // Then somebody changes one byte of the kept book.
    await page.evaluate(() => { window.practice.close(); return new Promise((done, fail) => {
      const ask = indexedDB.open('1994:practice');
      ask.onsuccess = () => {
        const tx = ask.result.transaction('book', 'readwrite');
        const store = tx.objectStore('book');
        store.get('head').onsuccess = (e) => { const head = e.target.result; head.files.find(([n]) => n === 'CVBCLIEN.DBF')[1][400] ^= 1; store.put(head, 'head'); };
        tx.oncomplete = () => { ask.result.close(); done(); };
        tx.onabort = () => fail(tx.error);
      };
    }); });
    assert.equal(await page.evaluate(() => window.begin(0).then(() => 'opened', window.whyNot)), 'damaged');
    await page.evaluate(() => window.clearPractice());
    await page.evaluate(() => window.begin(0));
    assert.equal((await kept(page)).rows, START_ROWS);
  },

  async desk_work_is_kept({ context }) {
    // Nobody can reach the keyboard of the old computer from the page. So the disk of the first computer gets what a person there would have left.
    const work = (page, what) => page.evaluate((w) => {
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (m, ...more) {
        if (m?.op !== 'start') return post.call(this, m, ...more);
        Worker.prototype.postMessage = post;
        const files = m.start.files.map(([name, bytes]) => [name, bytes.slice()]);
        const file = files.find(([name]) => name === (w === 'parts' ? 'CVBPECAS.DBF' : 'CVBCLIEN.DBF'))[1];
        const word = (at) => file[at] | (file[at + 1] << 8);
        const row = file.subarray(word(8) + 4 * word(10), word(8) + 5 * word(10)); // customer 5
        if (w === 'parts') file[3] = 7; // the day of the last change in its head, as when somebody worked with the parts
        else if (w === 'gone') row[0] = 42; // the mark of a deleted row
        else row.set(new TextEncoder().encode('(0019)555-0199'), new TextDecoder('latin1').decode(row).indexOf('(0019)555-0104'));
        return post.call(this, { ...m, start: { ...m.start, files } }, ...more);
      };
    }, what);
    const five = (page) => page.evaluate(() => window.practice.records().find((r) => r.key === '5')?.values.phone ?? 'gone');
    const joao = async (page) => (await kept(page)).names.filter((n) => n === 'SAMPLE, JOÃO').length;
    const OLD = '(0019)555-0104';
    for (const [what, takes, phone] of [['phone', 'found', '(0019)555-0199'], ['gone', 'last', OLD], ['parts', 'found', OLD]]) {
      let page = await open(context, false);
      await work(page, what);
      await page.evaluate(() => window.begin(0));
      const id = await save(page);
      assert.deepEqual(await asks(page, id, 1), { typings: 1, usable: true, kept: true, key: 'unsure' }, what);
      const waits = await save(page, { ...JOAO, name: 'Second' });
      // A reload in between loses nothing, and types nothing.
      const found = () => page.evaluate(() => window.practice.question().files.map(([n, b]) => [n, [...b]]));
      const before = await found();
      await page.close();
      page = await open(context);
      assert.deepEqual(await asks(page, id, 0), { typings: 0, usable: true, kept: true, key: 'unsure' }, what);
      assert.deepEqual(await found(), before, 'the disk exactly as it was found');
      assert.deepEqual([await five(page), await joao(page), (await database(page)).rev], [OLD, 0, 0], 'the shop has the last good book');
      await page.evaluate((b) => window.practice.choose(b, window.practice.question().number), takes);
      await page.waitForFunction((i) => window.practice.stored().has(i), waits, { timeout: 60000 });
      assert.equal(await five(page), phone, what);
      // In the book that was found our entry can be there already, so the copy does not say that it is saved. Without a person who looked it types nothing again.
      const now = await page.evaluate((i) => window.say(i).key, id);
      assert.equal(now, takes === 'found' ? 'unsure' : 'saved_in_browser', what);
      await page.evaluate(([i, v]) => window.practice.save(v, i), [id, JOAO]);
      await page.waitForTimeout(300);
      assert.equal(await joao(page), 1, 'once, not twice');
      await clean(page);
      await page.evaluate(() => window.practice.clear());
      await page.close();
    }
  },

  async every_letter_goes_through({ context }) {
    const page = await open(context);
    const all = [...new Set((await page.evaluate(() => window.letters)).toUpperCase().replace(' ', ''))].join('');
    for (let at = 0; at < all.length; at += 33) {
      const name = `A${all.slice(at, at + 33)}`;
      assert.equal((await reached(page, await save(page, { ...JOAO, name }), DONE)).state, 'saved', name);
      assert.equal((await kept(page)).names.at(-1), name);
    }
    return `${all.length} letters`;
  },

  async second_tab_is_refused({ context }) {
    const first = await open(context);
    const second = await open(context, false);
    assert.equal(await second.evaluate(() => window.begin(0).then(() => 'opened', window.whyNot)), 'open_elsewhere');
    await first.close();
    await second.waitForTimeout(200);
    assert.equal(await second.evaluate(() => window.begin(0).then(() => 'opened', window.whyNot)), 'opened');
  },
};

async function measure() {
  const files = readdirSync(join(out, 'assets')).map((name) => [name, readFileSync(join(out, 'assets', name))]);
  const { PRACTICE_BYTES } = { PRACTICE_BYTES: Number(/PRACTICE_BYTES = (\d+)/.exec(readFileSync(new URL('../../src/local/index.ts', import.meta.url), 'utf8'))[1]) };
  let sum = 0;
  for (const [name, raw] of files.filter(([n]) => ENGINE.test(`/${n}`) || n.startsWith('keep-'))) {
    const sent = name.endsWith('.pack') ? raw.length : gzipSync(raw, { level: 6 }).length;
    sum += sent;
    console.log(String(statSync(join(out, 'assets', name)).size).padStart(9), String(sent).padStart(8), name);
  }
  console.log('download', sum, 'bytes with gzip, named', PRACTICE_BYTES);
  assert.ok(Math.abs(sum - PRACTICE_BYTES) < 50000, 'the size on the button is wrong');
  const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];
  for (const engine of (process.env.ENGINES ?? 'chromium,firefox,webkit').split(',')) for (const slow of engine === 'chromium' ? [1, 4] : [1]) for (const pace of [0, 25]) {
    const browser = await playwright[engine].launch();
    const start = [];
    const each = [];
    let same;
    for (let round = 0; round < 3; round++) {
      const context = await browser.newContext();
      const page = await context.newPage();
      let hold;
      if (slow > 1) {
        // The browser's own slowing does not reach a worker (measured: the sum there stays as fast). So the process that runs
        // the page and its worker is held still for most of the time. The signals come a little late,
        // so this makes it 5 to 7 times slower, not 4. The sum below says how much it really was.
        const { processInfo } = await (await browser.newBrowserCDPSession()).send('SystemInfo.getProcessInfo');
        const pids = processInfo.filter((p) => p.type === 'renderer').map((p) => p.id);
        const all = (signal) => pids.forEach((pid) => { try { process.kill(pid, signal); } catch { /* it has ended */ } });
        let part = 0;
        hold = setInterval(() => all(part++ % (slow + 1) ? 'SIGSTOP' : 'SIGCONT'), 5);
        hold.free = () => { clearInterval(hold); all('SIGCONT'); };
      }
      await page.goto(`${site}?plain`);
      // The same sum in the page and in a worker says whether the slowing reaches both.
      same = await page.evaluate(async () => {
        const work = 'const t = performance.now(); let x = 0; for (let i = 0; i < 3e7; i++) x = (x * 31 + i) | 0; const ms = performance.now() - t;';
        const here = new Function(`${work} return x === 1 ? 0 : ms;`)();
        const there = await new Promise((done) => { new Worker(URL.createObjectURL(new Blob([`${work} postMessage(x === 1 ? 0 : ms)`]))).onmessage = (e) => done(e.data); });
        return [here, there].map(Math.round);
      });
      start.push(await page.evaluate(async (p) => { const t = performance.now(); await window.begin(p); return performance.now() - t; }, pace));
      for (let i = 0; i < 3; i++) {
        const t = await page.evaluate(() => performance.now());
        const end = await reached(page, await save(page), DONE);
        assert.equal(end.state, 'saved');
        each.push(await page.evaluate(() => performance.now()) - t);
      }
      hold?.free();
      await context.close();
    }
    console.log(engine, browser.version(), slow > 1 ? 'process held still 4 parts of 5' : 'free', `pace ${pace} ms`, 'start', Math.round(middle(start)), 'ms, save', Math.round(middle(each)), 'ms, slowest', Math.round(Math.max(...each)), 'ms; same sum in page and worker', same.join(' and '), 'ms');
    await browser.close();
  }
}

let bad = 0;
if (measuring) await measure();
else for (const engine of (process.env.ENGINES ?? 'chromium,firefox,webkit').split(',')) {
  const browser = await playwright[engine].launch();
  for (const [name, test] of Object.entries(tests)) {
    if (process.env.ONLY && process.env.ONLY !== name) continue;
    const context = await browser.newContext();
    const start = Date.now();
    try {
      const note = await Promise.race([test({ context, engine }), new Promise((_, fail) => { setTimeout(() => fail(Error('took over 2 minutes')), 120000).unref(); })]);
      console.log(note?.startsWith('only') ? 'SKIP' : 'pass', engine, name, `${Date.now() - start} ms`, note ?? '');
    } catch (error) { bad++; console.log('FAIL', engine, name, error.message, 'actual' in error ? JSON.stringify(error.actual) : ''); }
    await context.close();
  }
  await browser.close();
}
server.close();
process.exit(bad ? 1 : 0);
