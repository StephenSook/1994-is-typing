import { randomUUID } from 'node:crypto';
import { CutStatus, DoorAnswer } from '@1994/contract';
import type { Page } from '@playwright/test';

export const doors = ['old_pc', 'database', 'machine', 'wait', 'full', 'off', 'old_app', '401', '404', '429', 'no_screen'];
export const cuts = CutStatus.shape.state.options.map(state => 'cut_' + state);

function reply(state: string) {
  switch (state) {
    case '401': case '404': case '429': return { status: Number(state), json: { error: state } };
    case 'machine': case 'database': return { status: 202, json: DoorAnswer.parse({ source: 'starting', waitingFor: state, retryAfterSeconds: 1 }) };
    case 'wait': return { status: 202, json: DoorAnswer.parse({ source: state, retryAfterSeconds: 1 }) };
    case 'off': case 'full': return { status: 503, json: DoorAnswer.parse({ source: 'practice', reason: state }) };
    default: return { status: state === 'old_pc' ? 200 : 426, json: DoorAnswer.parse({ source: state }) };
  }
}

export async function door(page: Page, state: string) {
  await page.unroute('**/gate/door');
  if (state === 'no_screen') {
    // Last visit of this group. Staff cannot receive the picture or its bytes.
    await page.addInitScript(() => {
      window.WebSocket = class extends WebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          this.addEventListener('message', e => {
            const event = JSON.parse(e.data);
            if (event.t === 'snapshot') Object.assign(window, { receivedSnapshot: true });
            if (event.t === 'screen' || event.t === 'bytes') {
              e.stopImmediatePropagation();
              const { shopId, fence, seq } = event;
              this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ t: 'here', shopId, fence, seq }) }));
            }
          });
        }
      };
    });
    await page.route('**/gate/door', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: DoorAnswer.parse({ ...await response.json(), sees: 'no_screen' }) });
    });
  } else await page.route('**/gate/door', route => route.fulfill(reply(state)));
  await page.setViewportSize({ width: 390, height: 844 });
  const received = page.waitForResponse('**/gate/door');
  await page.goto('/');
  await received;
  await page.locator('.ph').waitFor();
  if (state === 'no_screen') await page.waitForFunction(() => 'receivedSnapshot' in window);
  else await page.locator('.strip .old-card').waitFor();
}

// Hold each poll answer until every measurement has finished. Ready and failed
// finish polling, so use a new request for the failed cut.
export async function power(page: Page) {
  let cutId = randomUUID();
  let state = 'asked';
  await page.route('**/gate/cut', route => route.fulfill({ status: 202, json: { cutId } }));
  await page.route('**/gate/cut/*', route => route.fulfill({ json: CutStatus.parse({ cutId, state }) }));
  return async (key: string) => {
    state = key.slice(4);
    if (state === 'failed') cutId = randomUUID();
    const received = page.waitForResponse('**/gate/cut/' + cutId);
    if (state === 'asked' || state === 'failed') {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator('[data-tape=power]').click();
      await page.locator('.ask button').last().click();
      await page.evaluate(() => scrollTo(0, 0));
    }
    await received;
  };
}
