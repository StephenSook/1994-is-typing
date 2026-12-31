// The workshop page. It shows every state of the look from recorded messages, without a server.
// It is a separate build and nothing in the product links to it.
import type { Vals } from '@1994/contract';
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import catAsleep from './draft-assets/cat.webp';
import catAwake from './draft-assets/cat-awake.webp';
import keysDay from './draft-assets/keys-down.webp';
import keysNight from './draft-assets/keys-down-night.webp';
import note from './draft-assets/note.webp';
import plateDay from './draft-assets/room-plate.webp';
import plateNight from './draft-assets/room-plate-night.webp';
import sheet from './draft-assets/room.json';
import { apply, atRest, MINE, olderReceipt, type Played } from './draft-assets/player';
import { sampleForm, samplePictures, sampleValues } from './draft-assets/sample';
import { RUN, STATES, type State, type StateName } from './draft-assets/states';
import { typedSoFar } from './desk/crossing';
import { Desk } from './desk/Desk';
import { hasLetter } from './desk/letters';
import type { RoomArt } from './desk/Room';
import type { WindowId } from './look/desktop/windows';
import type { ThemeKey } from './look/desktop/themes';
import { PhoneView } from './phone/view/PhoneView';
import type { Checked, Status } from './phone/view/types';
import './draft-assets/draft.css';

const ART: RoomArt = { sheet, day: { plate: plateDay, keys: keysDay }, night: { plate: plateNight, keys: keysNight }, cat: { asleep: catAsleep, awake: catAwake }, note };
const PROGRAM = { name: 'SCCV', year: 1994 };
const NOBODY: Vals = {};
const BLANK = samplePictures.find((p) => p.name === 'form-open')!.picture;

/** A small stand-in for the phone rules that another builder writes. Enough to show each state. */
function check(key: string, value: string): Checked {
  const field = sampleForm.fields.find((f) => f.key === key)!;
  if (!value.trim()) return { send: null, shown: '', problems: field.box.required ? [{ code: 'required' }] : [] };
  const at = [...value].findIndex((l) => !hasLetter(l.toUpperCase()) && !hasLetter(l));
  if (at >= 0) return { send: null, shown: '', problems: [{ code: 'letter', at, letter: [...value][at]! }] };
  if (!field.box.mask) return { send: value.toUpperCase(), shown: value.toUpperCase(), problems: [] };
  const digits = [...value.replace(/\D/g, '')];
  const shown = [...field.box.mask].map((m) => (m === '9' ? digits.shift() ?? ' ' : m)).join('').trimEnd();
  return { send: value, shown, problems: digits.length ? [{ code: 'mask' }] : [] };
}

interface Options { view?: 'room' | 'close'; theme?: ThemeKey; night?: boolean; open?: WindowId }
declare global { interface Window { show: (name: StateName, options?: Options) => void } }

function Workshop() {
  const [name, setName] = useState<StateName | 'arrive'>('arrive');
  const [run, setRun] = useState<Played>(atRest);
  const [values, setValues] = useState<Vals>(sampleValues);
  const [sent, setSent] = useState(true);
  const [askFor, setAskFor] = useState<string>();
  const [view, setView] = useState<'room' | 'close'>('room');
  const [theme, setTheme] = useState<ThemeKey>('shop');
  const [night, setNight] = useState(false);
  const [sound, setSound] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [round, setRound] = useState(0);
  const [said, setSaid] = useState('Workshop');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const state: State | undefined = name === 'arrive' ? undefined : STATES[name];

  const play = useCallback(() => {
    clearTimeout(timer.current);
    setRun(atRest);
    const step = (i: number) => {
      const next = RUN[i];
      if (!next) return;
      timer.current = setTimeout(() => { setRun((was) => apply(was, next[1])); step(i + 1); }, next[0]);
    };
    step(0);
  }, []);

  const show = useCallback((to: StateName) => {
    clearTimeout(timer.current);
    const next: State = STATES[to];
    setName(to);
    setRun(next.events.reduce(apply, next.startingFor === undefined ? atRest : { ...atRest, power: 'starting' }));
    setValues(next.values ?? NOBODY);
    setSent(next.sent ?? false);
    setAskFor(undefined);
    setRound((n) => n + 1);
  }, []);

  useEffect(() => {
    window.show = (to, options = {}) => {
      setQuiet(true);
      show(to);
      if (options.view) setView(options.view);
      if (options.theme) setTheme(options.theme);
      if (options.night !== undefined) setNight(options.night);
      if (options.open) setTimeout(() => document.querySelector<HTMLElement>(`[data-icon="${options.open}"]`)?.click(), 60);
      if (options.open) setTimeout(() => (document.activeElement as HTMLElement | null)?.blur(), 200);
    };
    timer.current = setTimeout(play, 0);
    return () => clearTimeout(timer.current);
  }, [play, show]);

  const mine = run.jobs.find((j) => j.id === MINE);
  const boxKey = mine?.state === 'typing' && run.power === 'on' ? [...run.phases].find(([, phase]) => phase === 'started')?.[0] : undefined;
  const box = sampleForm.fields.find((f) => f.key === boxKey)?.box.at;
  const checks = useMemo(() => Object.fromEntries(sampleForm.fields.map((f) => [f.key, check(f.key, values[f.key] ?? '')])), [values]);
  const status: Status = {
    key: state?.phone?.key ?? mine?.state ?? (sent ? 'waiting' : 'idle'), offline: state?.phone?.offline ?? false, waiting: state?.phone?.waiting ?? 0,
    position: (mine?.queuePosition ?? 0) + 1,
    line: mine?.receipt && { key: mine.receipt.kind, added: mine.receipt.rowsAfter! - mine.receipt.rowsBefore!, unchanged: mine.receipt.rowsBefore },
  };

  const save = () => {
    const bad = sampleForm.fields.find((f) => checks[f.key]!.problems.length);
    if (bad) { setAskFor(bad.key); return; }
    // The recording holds one entry only, so the workshop always plays that one.
    setValues(sampleValues); setSent(true); setName('typing'); play();
  };
  const receipt = mine?.receipt;

  return (
    <>
      <Desk
        art={ART} view={view} onView={setView} theme={theme} onTheme={setTheme} night={night} onNight={setNight} sound={sound} onSound={setSound}
        picture={run.picture} blank={BLANK} programName={PROGRAM.name} form={sampleForm} box={box} boxKey={boxKey} bytes={run.bytes}
        machine={{ power: run.power, practice: state?.practice ?? false, startingFor: state?.startingFor, steps: [{ key: 'asked', done: true }, { key: 'power', done: (state?.startingFor ?? 0) > 20000 }, { key: 'program', done: false }] }}
        jobs={run.jobs.map((j) => ({ ...j, mine: j.id === MINE, name: j.id === MINE ? values.name : undefined }))}
        copies={receipt ? [receipt, olderReceipt] : [olderReceipt]} receipt={receipt ?? olderReceipt}
        onCutPower={() => show(run.power === 'stopped' ? 'typing' : 'power')} onAnother={receipt ? () => show('empty') : undefined}
        onDownload={(rev) => setSaid(`Asked to download copy ${rev}`)} onRestore={(rev) => setSaid(`Asked to put copy ${rev} back`)}
        phone={
          <PhoneView
            key={round} form={sampleForm} program={PROGRAM} values={values} checks={checks} status={status} sent={sent} phases={run.phases} typed={box && run.picture ? typedSoFar(run.picture, box) : undefined}
            receipt={receipt} oldAnswer={state?.oldAnswer} startingSeconds={state?.startingFor === undefined ? undefined : state.startingFor / 1000} practice={state?.practice} sample={name === 'arrive'} askFor={askFor}
            onChange={(key, value) => setValues((was) => ({ ...was, [key]: value }))} onSave={save} onExample={() => setValues(sampleValues)}
            onAnother={() => show('empty')} onChangeIt={() => show('filled')} onTryAgain={() => show('waiting')} onKeepMine={() => show('waiting')} onKeepTheirs={() => show('empty')} onThere={() => show('empty')} onNotThere={() => show('waiting')}
          />
        }
      />
      {!quiet && (
        <label className="workshop"><span role="status">{said}</span>
          <select value={name} onChange={(e) => show(e.target.value as StateName)}>
            <option value="arrive" disabled>arrive</option>
            {Object.keys(STATES).map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Workshop /></StrictMode>);
