// Everything of the old computer: the bar, the glass, the windows and the line to the phone. Loaded after the phone's form.
import { useMemo, useState, type ReactNode, type RefObject } from 'react';
import { useClock } from '../app/useClock';
import type { OldScreenView } from '../look/crt';
import { Office } from '../look/desktop/Office';
import { useWindows } from '../look/desktop/windows';
import type { ThemeKey } from '../look/desktop/themes';
import { direction } from '../words';
import { useWords } from '../words/use';
import { Bar } from './Bar';
import { Hand } from './Hand';
import { machineOf, silence } from './machine';
import { PowerQuestion } from './Question';
import { Thread } from './Thread';
import type { DeskActs, DeskState } from './types';
import { useKeys } from './useKeys';
import { BAR, COLUMN, isSlab, type Layout } from './useSize';
import './desk.css';

export interface DeskProps extends Pick<DeskState, 'now' | 'form' | 'program' | 'old' | 'boxKey'> {
  /** The element that holds the old computer and the phone. */
  root: RefObject<HTMLElement | null>;
  act: DeskActs;
  layout: Layout;
  width: number;
  height: number;
  theme: ThemeKey;
  onTheme: (theme: ThemeKey) => void;
  sound: boolean;
  onSound: (on: boolean) => void;
  onPet?: () => void;
}

export default function Desk(p: DeskProps) {
  const { now, form, root, layout, width, height, act } = p;
  const [view, setView] = useState<OldScreenView | null>(null);
  const [asking, setAsking] = useState(false);
  const [menu, setMenu] = useState<string>();
  const [letterKeys, setLetterKeys] = useState(true);
  const slab = isSlab(width);
  const windows = useWindows(width - (slab ? COLUMN.slab : COLUMN.flat), height - BAR, direction(useWords().lang) === 'rtl');
  const machine = machineOf(now);
  // The clock runs only while there is a picture that can grow old.
  const silentFor = silence(now, useClock(machine === 'on' ? now.page?.lastSignal : undefined));
  const box = useMemo(() => (machine === 'on' ? form.fields.find((f) => f.key === p.boxKey)?.box.at : undefined), [form, p.boxKey, machine]);
  const state: DeskState = { now, form, program: p.program, old: p.old, machine, box, boxKey: box && p.boxKey, silentFor, act };

  useKeys(letterKeys, {
    m: () => p.onSound(!p.sound),
    t: () => { if (layout !== 'phone') setMenu('look'); },
  });

  const bar = (sitter?: ReactNode) => (
    <Bar
      sitter={sitter} layout={layout} windows={windows} theme={p.theme} onTheme={p.onTheme} sound={p.sound} onSound={p.onSound} letterKeys={letterKeys} onLetterKeys={setLetterKeys}
      menu={menu} onMenu={setMenu} onTake={act.take} onCut={act.cut && (() => setAsking(true))}
    />
  );
  return (
    <>
      {layout === 'phone'
        ? <Hand state={state} bar={bar} width={width} onView={setView} onPet={p.onPet} windows={windows} />
        : <>{bar()}<Office state={state} windows={windows} onView={setView} onPet={p.onPet} /></>}
      <Thread root={root} view={view} picture={now.page?.screen} box={box} name={box && p.boxKey} way={layout === 'phone' ? 'down' : 'across'} />
      {asking && <PowerQuestion onNo={() => setAsking(false)} onYes={() => { setAsking(false); act.cut?.(); }} />}
    </>
  );
}
