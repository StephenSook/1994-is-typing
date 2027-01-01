import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const playwright = require(process.env.PLAYWRIGHT_PACKAGE || 'playwright');

export async function launch() {
  const opened = [];
  try {
    for (const name of ['chromium','firefox','webkit']) {
      const engine = playwright[name];
      if (name!=='chromium' && !process.env.CI && !existsSync(engine.executablePath())) {
        console.log(name,'not installed');
        continue;
      }
      const browser = await engine.launch({headless:true,timeout:12000});
      const entry = {name,browser};
      opened.push(entry);
      const page = await browser.newPage({serviceWorkers:'block'});
      // Only these in-memory responses are reachable. No listening socket.
      const origin = 'https://checker.invalid/';
      await page.route('**/*', route=>{
        const url = route.request().url();
        if (url === origin) return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
        for (const file of ['web.js','web_bg.wasm']) {
          if (url === origin+file) return route.fulfill({path:'crates/web/pkg-web/'+file,
            contentType:file.endsWith('.js') ? 'text/javascript' : 'application/wasm'});
        }
        return route.abort();
      });
      await page.goto(origin);
      await page.evaluate(async()=>{
        const api = await import('/web.js');
        await api.default();
        globalThis.api = api;
      });
      entry.run = calls=>page.evaluate(batch=>batch.map(({op,meta,bytes})=>{
        try { return globalThis.api[op](meta,Uint8Array.from(bytes)); } catch (why) { return JSON.stringify({Refused:String(why)}); }
      }), calls);
    }
    return opened;
  } catch (e) {
    await close(opened);
    throw e;
  }
}

export async function close(opened) {
  await Promise.all(opened.map(e=>e.browser.close()));
}
