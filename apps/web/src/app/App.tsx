import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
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
import { practising, type NowStore } from './now';
import { inWords } from './programs';
import { customer, sccv } from './programs/sccv';
import { useLine, type Connect, type Practise } from './useLine';
import { usePhone } from './usePhone';
import { useLater } from '../phone/view/useLater';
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
  /** This visit began with "Forget everything". */
  forgotten: boolean;
  onForget: () => Promise<void>;
}

/** The one page: the old computer, and beside it or under it the phone. */
export function App({ session, store, connect, practise, words, onWords, forgotten, onForget }: Props) {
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
  const phone = usePhone({ store, now, session: own, line, practise: start, form, program: sccv, words, forgotten, forget, unsent });
  const later = useLater(phone.moves);
  useEffect(() => words.apply(), [words]);
  const speak = useCallback((lang: Language) => void chooseLanguage(lang).then(onWords), [onWords]);
  const pickTheme = (to: ThemeKey) => { session.keepSetting('theme', to); setTheme(to); };
  const turnLamp = (dark: boolean) => { session.keepSetting('night', dark ? 'on' : 'off'); setNight(dark); };

  return (
    <WordsContext value={words}>
      {/* The automatic example already waits for the rest of the phone. */}
      {later && <later.Sample now={now} store={store} session={own} line={line} form={learned} fields={phone.fields}
        fixed={sccv.fixed} reader={phone.reader} busy={inBrowser && (!!phone.entry || !isEmpty(phone.draft))} />}
      <div className="desk" data-layout={layout} data-slab={layout === 'flat' ? slabOf(width, height) : undefined} data-from-room={sitting || undefined} data-night={night || undefined} data-colours={theme} ref={root}>
        <Guard instead={<Bones layout={layout} now={now} />}>
          <Suspense fallback={<Bones layout={layout} now={now} />}>
            <Desk
              root={root} now={now} form={form} program={sccv} phone={phone} store={store} layout={layout} width={width} height={height}
              theme={theme} onTheme={pickTheme} night={night} onNight={turnLamp}
              onSit={setSitting} under={under}
            />
          </Suspense>
        </Guard>
        <main className="phone-slot on-picture"><PhoneView later={later} phone={phone} onLanguage={speak} /></main>
      </div>
      {layout === 'phone' && !roomFor(width, height) && <div ref={setUnder} />}
    </WordsContext>
  );
}
