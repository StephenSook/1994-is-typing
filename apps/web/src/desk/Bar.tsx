import { Menu, type MenuItem } from '../look/desktop/Menu';
import { PixelPicture } from '../look/desktop/PixelPicture';
import { THEMES, type ThemeKey } from '../look/desktop/themes';
import { WINDOW_IDS, WINDOWS, type useWindows } from '../look/desktop/windows';
import { brand } from '../words';
import { useWords } from '../words/use';
import type { ReactNode, RefObject } from 'react';
import type { Layout } from './useSize';

interface Props {
  layout: Layout;
  windows: ReturnType<typeof useWindows>;
  theme: ThemeKey;
  onTheme: (theme: ThemeKey) => void;
  sound: boolean;
  onSound: (on: boolean) => void;
  letterKeys: boolean;
  onLetterKeys: (on: boolean) => void;
  menu?: string;
  onMenu: (menu: string | undefined) => void;
  onCut?: () => void;
  onForget?: () => void;
  onBell: () => void;
  onAnother?: () => void;
  onTake?: () => void;
  night: boolean;
  onNight: (on: boolean) => void;
  /** Back to the room. Missing where this window has no space for it. */
  onStand?: () => void;
  /** Sits on the edge of the bar, where the words leave room. */
  sitter?: ReactNode;
  desk?: RefObject<HTMLButtonElement | null>;
}

/** The bar on top: the name, and three short menus. */
export function Bar(p: Props) {
  const { t } = useWords();
  const { layout, windows, menu } = p;
  const phone = layout === 'phone';
  const windowItems: MenuItem[] = [
    ...WINDOW_IDS.filter((id) => !phone || id !== 'program').map((id) => ({ key: id, label: t(WINDOWS[id].title), onPick: () => windows.open(id) })),
    ...(phone ? [] : [{ key: 'tidy', label: t('buttonTidy'), onPick: windows.tidyUp }]),
  ];
  const lookItems: MenuItem[] = THEMES.map((theme) => ({ key: theme.key, label: t(theme.name), checked: theme.key === p.theme, onPick: () => p.onTheme(theme.key) }));
  // The keys stand beside their entries. T opens the menu of the colours, so it is named only here.
  const key = (letter: string) => (phone || !p.letterKeys ? undefined : letter);
  const deskItems: MenuItem[] = [
    ...(p.onAnother ? [{ key: 'another', label: t('buttonAnother'), hint: key('N'), onPick: p.onAnother }] : []),
    ...(p.onStand ? [{ key: 'stand', label: t('buttonStand'), hint: key('Z'), onPick: p.onStand }] : []),
    { key: 'sound', label: t('buttonSound'), hint: key('M'), checked: p.sound, onPick: () => p.onSound(!p.sound) },
    { key: 'night', label: t('buttonNight'), checked: p.night, onPick: () => p.onNight(!p.night) },
    { key: 'bell', label: t('bell'), onPick: p.onBell },
    { key: 'keys', label: t('letterKeys'), hint: phone ? undefined : 'M N T Z', checked: p.letterKeys, onPick: () => p.onLetterKeys(!p.letterKeys) },
    ...(phone && p.onTake ? [{ key: 'take', label: t('buttonTake'), onPick: p.onTake }] : []),
    ...(p.onCut ? [{ key: 'power', label: t('buttonPower'), onPick: p.onCut }] : []),
    ...(p.onForget ? [{ key: 'forget', label: t('forget'), onPick: p.onForget }] : []),
  ];
  const one = (key: string, label: string, items: MenuItem[]) => (
    <Menu buttonRef={key === 'desk' ? p.desk : undefined} label={label} items={items} open={menu === key} onOpen={(open) => p.onMenu(open ? key : menu === key ? undefined : menu)} />
  );
  return (
    <header className="bar">
      <h1><PixelPicture name="cat" size={1} /><bdi dir="ltr">{brand}</bdi></h1>
      {p.sitter && <div className="bar-sitter">{p.sitter}</div>}
      {one('windows', t('windows'), windowItems)}
      {!phone && one('look', t('look'), lookItems)}
      {one('desk', t('desktop'), deskItems)}
      {!phone && p.onStand && <button type="button" className="bar-stand" onClick={p.onStand}>{t('buttonStand')}</button>}
      <SoundButton on={p.sound} onChange={p.onSound} />
    </header>
  );
}

/** Always in view: sound starts only after a tap, and one tap ends it. */
export function SoundButton({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { t } = useWords();
  return (
    <button type="button" className="bar-sound" aria-pressed={on} aria-label={t('buttonSound')} onClick={() => onChange(!on)}>
      <SoundIcon on={on} />
    </button>
  );
}

export function SoundIcon({ on }: { on: boolean }) {
  return (
    <svg width="22" height="18" viewBox="0 0 11 9" shapeRendering="crispEdges" fill="currentColor" aria-hidden="true">
      <path d="M0 3h2v3H0zM2 2h1v5H2zM3 1h1v7H3zM4 0h1v9H4z" />
      {on ? <path d="M7 3h1v3H7zM9 1h1v7H9zM8 1h1v1H8zM8 7h1v1H8z" /> : <path d="M6 3h1v1H6zM7 4h1v1H7zM8 5h1v1H8zM8 3h1v1H8zM6 5h1v1H6zM9 2h1v1H9zM9 6h1v1H9z" />}
    </svg>
  );
}
