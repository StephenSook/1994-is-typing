import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { layoutFor, roomFor, slabOf, useSize } from '../desk/useSize';
import type { ThemeKey } from '../look/desktop/themes';
import { PhoneView } from '../phone/view/PhoneView';
import type { Session } from '../session';
import { chooseLanguage, type Language } from '../words';
import { WordsContext, type Said } from '../words/use';
import { Bones } from './Bones';
import { isEmpty } from './entry';
import { Guard } from './Guard';
import { practising, type NowStore } from './now';
import type { OneTab } from './oneTab';
import { inWords } from './programs';
import { customer, sccv } from './programs/sccv';
import { useLine, type Connect, type Practise } from './useLine';
import { usePhone } from './usePhone';
import { useSample } from './useSample';
import '../look/desktop/themes.css';
import './app.css';

const WithDesk = lazy(() => import('./WithDesk'));

interface Props {
  session: Session;
  store: NowStore;
  /** Opens the line to the old computer. Null when this build has no address of one. */
  connect: Connect | null;
  /** Says whether this tab is the one that works. */
  tab: OneTab;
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
export function App({ session, store, connect, practise, tab, words, onWords, wordsAgain, forgotten, onForget }: Props) {
  const now = useSyncExternalStore(store.subscribe, store.get);
  const [width, height] = useSize();
  const [sitting, setSitting] = useState(false);
  /** The desk fades in once. After that it stands there, whatever becomes of the window. */
  const [comes, setComes] = useState(false);
  const layout = layoutFor(width, height, sitting);
  const root = useRef<HTMLDivElement>(null);
  const [under, setUnder] = useState<HTMLElement | null>(null);
  const [theme, setTheme] = useState(() => (session.setting('theme') ?? 'shop') as ThemeKey);
  const [night, setNight] = useState(() => session.setting('night') === 'on');
  const { t } = words;
  const learned = now.form ?? customer;
  const form = useMemo(() => inWords(learned, t), [learned, t]);
  const { line, start, leave } = useLine(connect, practise, session, store, customer, tab);
  const inBrowser = practising(now);
  const own = useMemo(() => (inBrowser ? session.practice() : session), [inBrowser, session]);
  // The line goes first, so that nothing is on its way when the stores are emptied.
  const forget = () => { leave(); return onForget(); };
  const phone = usePhone({ store, now, session: own, line, practise: start, form, program: sccv, words, forgotten, forget, entries: () => session.entries(), wordsAgain });
  // In the practice copy the person's own words go first: they asked for it, and one entry takes a while.
  useSample({ now, store, session: own, line, form: learned, fields: phone.fields, reader: phone.reader, busy: inBrowser && (!!phone.entry || !isEmpty(phone.draft)) });

  useEffect(() => words.apply(), [words]);
  const { didNotWork } = phone;
  const speak = useCallback((lang: Language) => void chooseLanguage(lang).then(onWords).catch(didNotWork), [onWords, didNotWork]);
  const pickTheme = (to: ThemeKey) => { session.keepSetting('theme', to); setTheme(to); };
  const turnLamp = (dark: boolean) => { session.keepSetting('night', dark ? 'on' : 'off'); setNight(dark); };

  // What the person wrote stays in this page. Everything that was told by the shop went when the other tab took over.
  if (!now.working) return <WordsContext value={words}><main className="ph other-tab"><p role="status">{t('otherTab')}</p><button type="button" className="ph-main" onClick={tab.take}>{t('useHere')}</button></main></WordsContext>;
  return (
    <WordsContext value={words}>
      <div className="desk" data-layout={layout} data-slab={layout === 'flat' ? slabOf(width, height) : undefined} data-from-room={comes || undefined} onAnimationEnd={(e) => { if (e.animationName === 'desk-comes' && e.target !== e.currentTarget) setComes(false); }} data-night={night || undefined} data-colours={theme} ref={root}>
        <Guard instead={<Bones layout={layout} now={now} />}>
          <Suspense fallback={<Bones layout={layout} now={now} />}>
            <WithDesk
              store={store} phone={phone} root={root} layout={layout} width={width} height={height} under={under}
              theme={theme} onTheme={pickTheme} night={night} onNight={turnLamp} onSit={(sits) => { setSitting(sits); setComes(sits); }}
            />
          </Suspense>
        </Guard>
        <main className="phone-slot on-picture"><PhoneView phone={phone} onLanguage={speak} /></main>
      </div>
      {layout === 'phone' && !roomFor(width, height) && <div ref={setUnder} />}
    </WordsContext>
  );
}
