// The practice copy on a plain page of its own: the real phone form, the real old screen, the page's real store.
// ?plain gives only the functions, for the measurements and the tests.
import { LiveEvent, type Vals } from '@1994/contract';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { clearPractice, openPractice, PRACTICE_LABEL, whyNot, type Practice } from '../../../src/local';
import { PracticeOffer, type PracticeOfferProps } from '../../../src/local/PracticeOffer';
import { BOXES, checkBox, map, practiceForm } from '../../../src/local/sccv';
import { OldScreen } from '../../../src/look/crt';
import { says } from '../../../src/phone/says';
import { initial, receive, type Page } from '../../../src/phone/store';
import { PhoneView } from '../../../src/phone/view/PhoneView';
import type { Status } from '../../../src/phone/view/types';
import './site.css';

const events: LiveEvent[] = [];
const wrong: unknown[] = [];
let page: Page | undefined;
let changed = () => {};
function onEvent(e: LiveEvent) {
  const read = LiveEvent.safeParse(e);
  if (!read.success) wrong.push([e, read.error.issues]);
  events.push(e);
  page = receive(page ?? initial(e.shopId), e, Date.now());
  changed();
}
const say = (practice: Practice, id: string) => says(page!, id, { mode: 'practice', storedJobId: practice.stored().has(id) ? id : undefined });
async function begin(pace?: number) {
  const practice = await openPractice({ onEvent, pace });
  Object.assign(window, { practice });
  return practice;
}
Object.assign(window, { events, wrong, letters: map.text.provenLetters, begin: async (pace?: number) => (await begin(pace)).shopId, clearPractice, whyNot, say: (id: string) => say((window as unknown as { practice: Practice }).practice, id), page: () => page });

function Site() {
  const [practice, setPractice] = useState<Practice>();
  const [offer, setOffer] = useState<Pick<PracticeOfferProps, 'loading' | 'problem'>>({});
  const [values, setValues] = useState<Vals>({});
  const [id, setId] = useState<string>();
  const [askFor, setAskFor] = useState<string>();
  const [, draw] = useState(0);
  useEffect(() => { changed = () => draw((n) => n + 1); return () => { changed = () => {}; }; }, []);
  async function start() {
    setOffer({ loading: true });
    try { setPractice(await begin()); setOffer({}); } catch (error) { setOffer({ problem: whyNot(error) }); }
  }
  if (!practice || !page) return <PracticeOffer {...offer} onStart={() => void start()} onNewBook={() => void clearPractice().then(start)} />;

  const phases = page.boxes.get(id ?? '') ?? new Map();
  const now = [...phases].find(([, p]) => p === 'started')?.[0];
  const at = BOXES.find((b) => b.key === now)?.at;
  const checks = Object.fromEntries(BOXES.map((b) => [b.key, checkBox(b, values[b.key] ?? '')]));
  return (
    <main className="site">
      <h1>{PRACTICE_LABEL}</h1>
      <div className="site-screen"><OldScreen screen={page.screen ?? null} label="The old program" lang="pt" follow={innerWidth < 700 ? { rows: 13 } : null} box={at ? { row: at[0], col: at[1], length: at[2] } : null} /></div>
      <PhoneView
        form={practiceForm} program={{ name: 'SCCV', year: null }} values={values} checks={checks} sent={!!id} practice phases={phases} askFor={askFor}
        status={(id ? say(practice, id) : { key: 'practice', offline: false, waiting: 0 }) as Status} receipt={page.jobs.get(id ?? '')?.receipt}
        onChange={(key, value) => setValues((v) => ({ ...v, [key]: value }))}
        onExample={() => setValues({ name: 'SAMPLE, João', address: 'Rua da Amostra 8', city: 'São Paulo', postcode: '13010-000', state: 'SP', phone: '0019 555-0101', birthday: '14/03/1961', group: 'N' })}
        onSave={() => void practice.save(values).then((a) => (a.problem ? setAskFor(a.problem.key) : setId(a.id)))}
        onAnother={() => { setId(undefined); setValues({}); }}
      />
    </main>
  );
}
if (!location.search.includes('plain')) createRoot(document.getElementById('root')!).render(<StrictMode><Site /></StrictMode>);
