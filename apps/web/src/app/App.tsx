import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { DeskActs } from '../desk/types';
import { machineOf } from '../desk/machine';
import { layoutFor, roomFor, slabOf, useSize } from '../desk/useSize';
import type { ThemeKey } from '../look/desktop/themes';
import { unsentWords } from '../phone/left';
import { PhoneView } from '../phone/view/PhoneView';
import type { Session } from '../session';
import { chooseLanguage, type Language } from '../words';
import { WordsContext, type Said } from '../words/use';
import { Bones } from './Bones';
import { isEmpty } from './entry';
import { Guard } from './Guard';
import { boxNow, practising, savedBy, settled, type NowStore } from './now';
import { inWords } from './programs';
import { customer, sccv } from './programs/sccv';
import { useLine, type Connect, type Practise } from './useLine';
import { usePhone } from './usePhone';
import { useSample } from './useSample';
import { useSounds } from './useSounds';
import '../look/desktop/themes.css';
import './app.css';

const Desk = lazy(() => import('../desk/Desk'));

interface Props {
  session: Session;
  store: NowStore;
  /** Opens the line to the old computer. Null when this build has no address of one. */
  connect: Connect | null;
  /** Starts the copy of the program in this browser, after a tap on its offer. */
  practise: Practise;
  words: Said;
  onWords: (words: Said) => void;
  /** Set while the page speaks English only because the words of the person did not come. */
  wordsAgain?: () => Promise<void>;
  /** This visit began with "Forget everything". */
  forgotten: boolean;
  onForget: () => Promise<void>;
}

/** The one page: the old computer, and beside it or under it the phone. */
export function App({ session, store, connect, practise, words, onWords, wordsAgain, forgotten, onForget }: Props) {
  const now = useSyncExternalStore(store.subscribe, store.get);
  const [width, height] = useSize();
  const [sitting, setSitting] = useState(false);
  const layout = layoutFor(width, height, sitting);
  const root = useRef<HTMLDivElement>(null);
  const [under, setUnder] = useState<HTMLElement | null>(null);
  const [theme, setTheme] = useState(() => (session.setting('theme') ?? 'shop') as ThemeKey);
  const [night, setNight] = useState(() => session.setting('night') === 'on');
  const { t } = words;
  const learned = now.form ?? customer;
  const form = useMemo(() => inWords(learned, t), [learned, t]);
  const { line, start, leave } = useLine(connect, practise, session, store, customer);
  const inBrowser = practising(now);
  const own = useMemo(() => (inBrowser ? session.practice() : session), [inBrowser, session]);
  // The line goes first, so that nothing is on its way when the stores are emptied.
  const forget = () => { leave(); return onForget(); };
  const unsent = unsentWords(session.unsent(), t);
  const phone = usePhone({ store, now, session: own, line, practise: start, form, program: sccv, words, forgotten, forget, unsent, wordsAgain });
  // In the practice copy the person's own words go first: they asked for it, and one entry takes a while.
  useSample({ now, store, session: own, line, form: learned, fields: phone.fields, fixed: sccv.fixed, reader: phone.reader, busy: inBrowser && (!!phone.entry || !isEmpty(phone.draft)) });
  const sounds = useSounds(store);

  useEffect(() => words.apply(), [words]);
  const { didNotWork } = phone;
  const speak = useCallback((lang: Language) => void chooseLanguage(lang).then(onWords).catch(didNotWork), [onWords, didNotWork]);
  const pickTheme = (to: ThemeKey) => { session.keepSetting('theme', to); setTheme(to); };
  const turnLamp = (dark: boolean) => { session.keepSetting('night', dark ? 'on' : 'off'); setNight(dark); };

  const { run } = phone;
  const keyboard = now.page?.keyboard;
  const mine = keyboard?.holder === 'person' && keyboard.mine;
  const runs = now.link === 'open' && machineOf(now) === 'on';
  const ready = !inBrowser && runs;
  // As the phone says it: another entry only when nothing of the last one is open. After a refusal the words are still needed.
  const done = phone.job && (phone.sample ? settled(phone.job) : !!savedBy(now, phone.job) || phone.job.state === 'undone');
  const act: DeskActs = {
    practise: phone.practise,
    forget: { run: () => void phone.forget(), unsent },
    ...(now.practice === 'open' && { download: (file: string) => void run(async (l) => { const found = l.files?.().find(([name]) => name === file); if (found) (await import('../phone/view/later')).handOver(...found); }) }),
    ...((ready || (runs && now.practice === 'open')) && { cut: (q) => void run((l) => l.cut(q)), lookAgain: (id) => void run((l) => l.lookAgain(id)) }),
    ...(ready && { restore: (q) => void run((l) => l.restore(q)), previewUndo: phone.previewUndo, undo: phone.undo }),
    ...(ready && !mine && { take: () => void run((l) => l.takeKeyboard()) }),
    ...(mine && { give: () => void run(async (l) => l.giveKeyboard()), press: (key) => void run(async (l) => l.press(key)) }),
  };

  return (
    <WordsContext value={words}>
      <div className="desk" data-layout={layout} data-slab={layout === 'flat' ? slabOf(width, height) : undefined} data-from-room={sitting || undefined} data-night={night || undefined} data-colours={theme} ref={root}>
        <Guard instead={<Bones layout={layout} now={now} />}>
          <Suspense fallback={<Bones layout={layout} now={now} />}>
            <Desk
              root={root} now={now} form={form} program={sccv} old={phone.old} boxKey={boxNow(now)?.key} act={act} layout={layout} width={width} height={height}
              theme={theme} onTheme={pickTheme} night={night} onNight={turnLamp} sound={sounds.on} onSound={sounds.set} play={sounds.play}
              onSit={setSitting} under={under} onBell={() => { if (!phone.entry && isEmpty(phone.draft)) phone.useExample(); }} onAnother={done ? phone.another : undefined}
            />
          </Suspense>
        </Guard>
        <main className="phone-slot on-picture"><PhoneView phone={phone} onLanguage={speak} /></main>
      </div>
      {layout === 'phone' && !roomFor(width, height) && <div ref={setUnder} />}
    </WordsContext>
  );
}
