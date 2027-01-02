// The practice copy for real browsers. The visible page is the page that we ship, without the address of a shop.
// ?plain gives only the functions, for the measurements and the tests.
import { LiveEvent } from '@1994/contract';
import { createRoot } from 'react-dom/client';
import { atRest, openNow } from '../../../src/app/now';
import { openPracticeLine } from '../../../src/app/practiceLine';
import { Visit } from '../../../src/app/Visit';
import { clearPractice, openPractice, whyNot, type Practice } from '../../../src/local';
import { map } from '../../../src/local/sccv';
import { fits } from '../../../src/phone/match';
import { says } from '../../../src/phone/says';
import { initial, receive, type Page } from '../../../src/phone/store';
import { openSession } from '../../../src/session';
import { loadWords } from '../../../src/words';
import './site.css';

const events: LiveEvent[] = [];
const wrong: unknown[] = [];
let page: Page | undefined;
function check(e: LiveEvent) {
  const read = LiveEvent.safeParse(e);
  if (!read.success) wrong.push([e, read.error.issues]);
  events.push(e);
  // The copy is the shop itself, so its words prove. Only the code says so, as in practiceLine.ts.
  page = receive(page ?? { ...initial(e.shopId), local: (job) => fits(job, { mode: 'practice' }) }, e, Date.now());
}
/** The real one, and the test hears what it says. */
const open: typeof openPractice = async (options) => {
  const practice = await openPractice({ ...options, onEvent(e) { check(e); options.onEvent(e); } });
  Object.assign(window, { practice });
  return practice;
};
const say = (practice: Practice, id: string) => says(page!, id, { mode: 'practice', stored: practice.stored() });
Object.assign(window, {
  events, wrong, letters: map.text.provenLetters, clearPractice, whyNot, page: () => page,
  begin: async (pace?: number) => (await open({ onEvent: () => undefined, pace })).shopId,
  say: (id: string) => say((window as unknown as { practice: Practice }).practice, id),
});

if (!location.search.includes('plain')) {
  void loadWords().then((words) => createRoot(document.getElementById('root')!).render(
    <Visit begin={() => { const session = openSession(); return { session, store: openNow(atRest(false, session.mine(), 0)) }; }} connect={null} practise={(options) => openPracticeLine({ ...options, open })} words={words} />,
  ));
}
