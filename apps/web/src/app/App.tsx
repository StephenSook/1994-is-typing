import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { DeskActs } from '../desk/types';
import { machineOf } from '../desk/machine';
import { isSlab, layoutFor, roomFor, useSize } from '../desk/useSize';
import { THEMES, themeStyle, type ThemeKey } from '../look/desktop/themes';
import { PhoneView } from '../phone/view/PhoneView';
import type { Session } from '../session';
import { chooseLanguage, type Language } from '../words';
import { WordsContext, type Said } from '../words/use';
import { Bones } from './Bones';
import { isEmpty } from './entry';
import { Guard } from './Guard';
import { boxNow, type NowStore } from './now';
import { inWords } from './programs';
import { customer, sccv } from './programs/sccv';
import { useLine, type Connect } from './useLine';
import { usePhone } from './usePhone';
import { useSample } from './useSample';
import { useSounds } from './useSounds';
import './app.css';

const Desk = lazy(() => import('../desk/Desk'));

interface Props {
  session: Session;
  store: NowStore;
  /** Opens the line to the old computer. Null when this build has no address of one. */
  connect: Connect | null;
  words: Said;
}

/** The one page: the old computer, and beside it or under it the phone. */
export function App({ session, store, connect, words: first }: Props) {
  const [words, setWords] = useState(first);
  const now = useSyncExternalStore(store.subscribe, store.get);
  const [width, height] = useSize();
  const [sitting, setSitting] = useState(false);
  const layout = layoutFor(width, height, sitting);
  const root = useRef<HTMLDivElement>(null);
  const [under, setUnder] = useState<HTMLElement | null>(null);
  const [theme, setTheme] = useState<ThemeKey>(() => THEMES.find((t) => t.key === session.setting('theme'))?.key ?? 'shop');
  const [night, setNight] = useState(() => session.setting('night') === 'on');
  const { t } = words;
  const form = useMemo(() => inWords(customer, t), [t]);
  const line = useLine(connect, session, store, customer);
  const phone = usePhone({ store, now, session, line, form, program: sccv, words });
  useSample({ now, store, session, line, form: customer, fields: phone.fields, reader: phone.reader });
  const sounds = useSounds(store);

  useEffect(() => words.apply(), [words]);
  const speak = useCallback((lang: Language) => void chooseLanguage(lang).then(setWords), []);
  const pickTheme = (to: ThemeKey) => { session.keepSetting('theme', to); setTheme(to); };
  const turnLamp = (dark: boolean) => { session.keepSetting('night', dark ? 'on' : 'off'); setNight(dark); };

  const { run } = phone;
  const keyboard = now.page?.keyboard;
  const mine = keyboard?.holder === 'person' && keyboard.mine;
  const ready = now.link === 'open' && machineOf(now) === 'on';
  const act: DeskActs = {
    ...(ready && { cut: () => void run((l) => l.cut()), restore: (rev: number) => void run((l) => l.restore(rev)) }),
    ...(ready && !mine && { take: () => void run((l) => l.takeKeyboard()) }),
    ...(mine && { give: () => void run(async (l) => l.giveKeyboard()), press: (key) => void run(async (l) => l.press(key)) }),
  };

  return (
    <WordsContext value={words}>
      <div className="desk" data-layout={layout} data-slab={(layout === 'flat' && isSlab(width)) || undefined} data-from-room={sitting || undefined} data-night={night || undefined} ref={root} style={themeStyle(theme)}>
        <Guard instead={<Bones layout={layout} now={now} />}>
          <Suspense fallback={<Bones layout={layout} now={now} />}>
            <Desk
              root={root} now={now} form={form} program={sccv} old={phone.old} boxKey={boxNow(now)?.key} act={act} layout={layout} width={width} height={height}
              theme={theme} onTheme={pickTheme} night={night} onNight={turnLamp} sound={sounds.on} onSound={sounds.set} play={sounds.play}
              onSit={setSitting} under={under} onBell={() => { if (!phone.entry && isEmpty(phone.draft)) phone.useExample(); }}
            />
          </Suspense>
        </Guard>
        <main className="phone-slot on-picture"><PhoneView phone={phone} onLanguage={speak} /></main>
      </div>
      {layout === 'phone' && !roomFor(width, height) && <div ref={setUnder} />}
    </WordsContext>
  );
}
