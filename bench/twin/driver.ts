// Stands where pc.worker.ts looks for its driver, in this build only. Our own driver runs behind it, not changed by one letter.
// It does three things for both sides alike: it plants the fault, it writes down every key, and it picks who types.
import * as own from '../../apps/web/src/local/driver';
import { BOXES, CODE, QUESTIONS, TODAY } from '../../apps/web/src/local/sccv';
import type { Plant } from './jobs';
import { typePlain, type Key } from './plain';

export { onMenu, openCustomer, Stop } from '../../apps/web/src/local/driver';
export type { Frame, Pc, Plan, Tell } from '../../apps/web/src/local/driver';

export type DeskWork = { plan: own.Plan } | { number: string; phone: string };
/** What the page answers when a typer is about to begin. `desk` is what a person at the old computer does first. */
export interface Orders { plant?: Exclude<Plant, { t: 'desk' }>; desk?: DeskWork; keys?: Key[] }
/** One press: which key, in which box the cursor stood, and what the program asked at that moment. */
export type Note =
  | { t: 'begin' }
  | { t: 'key'; letter: number; scan: number; at: string; asks: string }
  | { t: 'planted'; what: string; at: string }
  | { t: 'dropped' } // the old computer keeps 15 keys. One more is lost, as on a real one
  | { t: 'desk done'; screen: number[] }
  | { t: 'power' }
  | { t: 'end'; how: string; screen: number[] };

const line = new BroadcastChannel('twin');
const note = (n: Note) => { line.postMessage(n); };
const orders = () => new Promise<Orders>((done) => {
  line.onmessage = (e: MessageEvent<Orders>) => { line.onmessage = null; done(e.data); };
  note({ t: 'begin' });
});

const WHERE: readonly (readonly [string, own.At])[] = [['number', CODE], ['today', TODAY], ['question', QUESTIONS], ...BOXES.map((b) => [b.key, b.at] as const)];
const place = (f: own.Frame) => WHERE.find(([, at]) => own.inside(f, at))?.[0] ?? (own.onMenu(f) ? 'menu' : 'elsewhere');
const asks = (f: own.Frame) => String.fromCharCode(...f.cells.subarray(23 * 80 + 12, 24 * 80).map((b) => (b < 32 || b > 126 ? 32 : b))).trim();
const again = 'Deseja continuar';

function watched(pc: own.Pc, plant: Orders['plant'], plain: boolean): own.Pc {
  let used = false;
  let dead = false;
  let typed = 0;
  const planted = (what: string, at: string) => { used = true; note({ t: 'planted', what, at }); };
  const push = (letter: number, scan: number) => { if (pc.waiting() >= 15) note({ t: 'dropped' }); else pc.press(letter, scan); };
  return {
    frame: () => pc.frame(), waiting: () => pc.waiting(), now: () => pc.now(),
    // After the power went nothing goes on. The page takes the computer away.
    sleep: (ms) => (dead ? new Promise<void>(() => undefined) : pc.sleep(ms)),
    press(letter, scan = 0) {
      if (dead) return;
      const f = pc.frame();
      const at = place(f);
      const question = asks(f);
      if (plant?.t === 'power' && !used) {
        const now = plant.box === 'saved' ? at === 'question' && question.startsWith(again) : at === plant.box && typed++ === plant.after;
        if (now) {
          planted('the power goes', at);
          dead = true;
          note({ t: 'power' });
          if (plain) throw new own.Stop('stopped', 'the power went');
          return;
        }
      }
      if (plant?.t === 'touch' && !used && at === plant.box) { planted('a key is touched at the old computer', at); push(0, plant.scan); }
      note({ t: 'key', letter, scan, at, asks: question });
      if (plant?.t === 'lost' && !used && letter === 13 && at === plant.box) return planted('this Enter never arrives', at);
      push(letter, scan);
      if (plant?.t === 'twice' && !used && letter === 13 && at === plant.box) { planted('this Enter counts twice', at); push(letter, scan); }
    },
  };
}

/** The person at the old computer. No person is there: our program presses the keys for them, and waits between them. */
async function deskWork(pc: own.Pc, work: DeskWork) {
  if ('plan' in work) await own.typeCustomer(pc, work.plan, () => undefined);
  else {
    const press = async (letter: number, scan = 0) => { pc.press(letter, scan); await pc.sleep(150); };
    const enter = () => press(13, 0x1c);
    await enter();
    for (const c of work.number) await press(c.charCodeAt(0));
    await enter();
    await press(65); // A: change this customer
    for (let i = 0; i < 5; i++) await enter(); // name, address, city, postcode, state
    for (const c of work.phone) await press(c.charCodeAt(0));
    for (let i = 0; i < 5; i++) await enter(); // rg, cic, birthday, today, group
    await press(83); // the data are right
    await press(78); // back to the menu
    await own.menu(pc);
  }
  note({ t: 'desk done', screen: [...pc.frame().cells] });
}

export async function typeCustomer(pc: own.Pc, plan: own.Plan, tell: own.Tell) {
  const { plant, desk, keys } = await orders();
  if (desk) await deskWork(pc, desk);
  let how = 'finished';
  try {
    if (keys) await typePlain(watched(pc, plant, true), keys);
    else await own.typeCustomer(watched(pc, plant, false), plan, tell);
  } catch (error) { how = error instanceof own.Stop ? error.message : String(error); throw error; }
  finally { note({ t: 'end', how, screen: [...pc.frame().cells] }); }
}
