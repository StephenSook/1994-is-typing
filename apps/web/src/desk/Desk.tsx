import { useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Inside, Office, type OfficeState } from '../look/desktop/Office';
import { Menu, type MenuItem } from '../look/desktop/Menu';
import { PixelPicture } from '../look/desktop/PixelPicture';
import { THEMES, themeStyle, type ThemeKey } from '../look/desktop/themes';
import { useWindows, WINDOW_IDS, WINDOWS, type WindowId } from '../look/desktop/windows';
import { OldScreen } from './OldScreen';
import { usePurr } from './Purr';
import { PowerQuestion, Room, type RoomArt } from './Room';
import { Thread } from './Thread';
import { useKeys } from './useKeys';
import { layoutFor, useSize } from './useSize';
import { WakeCard } from './WakeCard';
import type { Crop } from './letters';
import type { BoxAt } from './types';
import './desk.css';

const WHOLE: Crop = { row: 0, col: 0, rows: 25, cols: 80 };
const BAR = 40;
const COLUMN = { slab: 408, flat: 352 };

export interface DeskProps extends OfficeState {
  art: RoomArt;
  /** The phone form. The same one in every layout. */
  phone: ReactNode;
  view: 'room' | 'close';
  onView: (view: 'room' | 'close') => void;
  theme: ThemeKey;
  onTheme: (theme: ThemeKey) => void;
  night: boolean;
  onNight: (on: boolean) => void;
  sound: boolean;
  onSound: (on: boolean) => void;
  onCutPower?: () => void;
  onPet?: () => void;
  /** Starts another entry. Given only when the last one is settled. */
  onAnother?: () => void;
}

/** The part of the old screen that a phone can show at full size. The box is on the last row, so the line leaves it without crossing a word. */
export function cropFor(box: BoxAt, cols: number, rows: number): Crop {
  return { rows, cols, row: Math.max(0, Math.min(25 - rows, box[0] - rows + 1)), col: Math.max(0, Math.min(80 - cols, box[1] - 12)) };
}

export function Desk(p: DeskProps) {
  const [width, height] = useSize();
  const layout = layoutFor(width, height);
  const view = layout === 'room' ? p.view : 'close';
  const root = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);
  const [menu, setMenu] = useState<string>();
  const [letterKeys, setLetterKeys] = useState(true);
  const [sheet, setSheet] = useState<WindowId>();
  const slab = width >= 1200;
  const windows = useWindows(width - (slab ? COLUMN.slab : COLUMN.flat), height - BAR);
  const [pet, purr] = usePurr(p.onPet);
  const off = p.machine.power === 'stopped';

  /** The camera leans in to the desk or back to the room. The old screen and the phone keep their place in the eye. */
  const go = (to: 'room' | 'close') => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still || !document.startViewTransition) return p.onView(to);
    document.startViewTransition(() => flushSync(() => p.onView(to)));
  };

  useKeys(letterKeys, {
    Escape: () => { if (sheet) setSheet(undefined); else if (view === 'close' && layout === 'room') go('room'); },
    z: () => { if (layout === 'room') go(view === 'room' ? 'close' : 'room'); },
    m: () => p.onSound(!p.sound),
    t: () => { if (view === 'close' && layout !== 'phone') setMenu('look'); },
    n: () => p.onAnother?.(),
  });

  const small = Math.floor(width / 8);
  // A tablet has room for the whole old screen. A phone shows it small, and leans in while a box is being typed.
  const whole = width >= 656;
  const strip = useMemo(() => (p.box && !whole ? cropFor(p.box, small, 12) : WHOLE), [p.box, small, whole]);

  const windowItems: MenuItem[] = [
    ...WINDOW_IDS.map((id) => ({ key: id, label: WINDOWS[id].title, onPick: () => (layout === 'phone' ? setSheet(id) : windows.open(id)) })),
    ...(layout === 'phone' ? [] : [{ key: 'tidy', label: 'Tidy up', onPick: windows.tidyUp }]),
  ];
  const deskItems: MenuItem[] = [
    { key: 'sound', label: 'Sound', hint: 'M', checked: p.sound, onPick: () => p.onSound(!p.sound) },
    { key: 'keys', label: 'Letter keys', checked: letterKeys, onPick: () => setLetterKeys(!letterKeys) },
    ...(p.onCutPower ? [{ key: 'power', label: 'Cut the power', onPick: () => setAsking(true) }] : []),
  ];
  const lookItems: MenuItem[] = THEMES.map((t) => ({ key: t.key, label: t.name, checked: t.key === p.theme, onPick: () => p.onTheme(t.key) }));
  const openMenu = (key: string) => (open: boolean) => setMenu((was) => (open ? key : was === key ? undefined : was));
  const thread = (crop: Crop, way: 'across' | 'down') => <Thread root={root} picture={p.picture} crop={crop} box={p.box} name={p.box ? p.boxKey : undefined} way={way} />;

  if (view === 'room') {
    return (
      <div className="desk" ref={root}>
        <Room
          art={p.art} width={width} height={height} picture={p.picture} machine={p.machine} box={p.box} boxName={p.form.fields.find((f) => f.key === p.boxKey)?.label} bytes={p.bytes} phone={p.phone}
          night={p.night} sound={p.sound} asking={asking} onSit={() => go('close')} onNight={p.onNight} onSound={p.onSound} onAskPower={setAsking} onCutPower={p.onCutPower} onPet={p.onPet}
        />
        {thread(WHOLE, 'across')}
      </div>
    );
  }

  const bar = (
    <header className="bar">
      <h1><PixelPicture name="cat" size={1} />1994 Is Typing</h1>
      <Menu label="Windows" items={windowItems} open={menu === 'windows'} onOpen={openMenu('windows')} />
      {layout !== 'phone' && <Menu label="Look" items={lookItems} open={menu === 'look'} onOpen={openMenu('look')} />}
      <Menu label="Desk" items={deskItems} open={menu === 'desk'} onOpen={openMenu('desk')} />
      {layout === 'room' && <button type="button" className="bar-back" onClick={() => go('room')}>Stand up</button>}
    </header>
  );
  const question = asking && <PowerQuestion onNo={() => setAsking(false)} onYes={() => { setAsking(false); p.onCutPower?.(); }} />;

  if (layout === 'phone') {
    const starting = p.machine.power === 'starting';
    return (
      <div className="desk hand" ref={root} style={themeStyle(p.theme)}>
        {bar}
        <section className="strip" aria-label="The old computer" style={{ '--cols': strip.cols } as object}>
          <button type="button" className="strip-cat" aria-label={off ? 'The shop cat, awake now' : 'Pet the shop cat, asleep on the warm monitor'} onClick={pet}><PixelPicture name={off ? 'catAwake' : 'cat'} size={2} />{purr}</button>
          <div className="strip-glass" style={{ height: whole ? 416 : 200 }}>
            <OldScreen picture={p.picture} crop={strip} zoom={p.box || whole ? 1 : 0.5} box={p.box} boxName={p.boxKey} silentFor={p.machine.silentFor} dark={off}>
              {starting && <WakeCard startingFor={p.machine.startingFor} steps={p.machine.steps} />}
            </OldScreen>
          </div>
        </section>
        <div className="hand-phone">{p.phone}</div>
        {thread(strip, 'down')}
        {sheet && (
          <section className="sheet" role="dialog" aria-modal="true" aria-label={WINDOWS[sheet].title} onKeyDown={(e) => { if (e.key === 'Escape') setSheet(undefined); }}>
            <header><h2>{WINDOWS[sheet].title}</h2><button type="button" autoFocus onClick={() => setSheet(undefined)}>Close</button></header>
            <div className="sheet-in"><Inside id={sheet} state={p} /></div>
          </section>
        )}
        {question}
      </div>
    );
  }

  return (
    <div className="desk flat" ref={root} data-slab={slab || undefined} style={themeStyle(p.theme)}>
      {bar}
      <Office state={p} windows={windows} catAwake={off} onPet={p.onPet} />
      <div className={slab ? 'flat-phone slab' : 'flat-phone'}>{p.phone}</div>
      {thread(WHOLE, 'across')}
      {question}
    </div>
  );
}
