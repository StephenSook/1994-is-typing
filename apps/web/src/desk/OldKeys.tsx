import { NamedKey } from '@1994/contract';
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useLeft } from '../app/useClock';
import { screenText } from '../look/crt';
import { useWords } from '../words/use';
import type { DeskState } from './types';

const FROM_KEYBOARD: Record<string, NamedKey> = { Escape: 'Esc', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
/** Arrows as pictures, turned from the one that points up. */
const TURN: Partial<Record<NamedKey, number>> = { Up: 0, Right: 90, Down: 180, Left: 270 };
const known = new Set<string>(NamedKey.options);

/** What the old screen itself offers, such as "F2=Save" or "<F1>-Espaco de Disco". Each one becomes a button. */
export function offered(lines: readonly string[]): { key: NamedKey; words: string }[] {
  const out = new Map<NamedKey, string>();
  for (const line of lines) {
    for (const [, name, words] of line.matchAll(/(?<![\p{L}\d])<?(F\d{1,2}|ESC|ENTER|TAB|INS|DEL|PGUP|PGDN)>?\s*[=:-]\s*(\p{L}[\p{L}.]*(?: [\p{L}.]+)*)/giu)) {
      const key = ({ ESC: 'Esc', ENTER: 'Enter', TAB: 'Tab', INS: 'Insert', DEL: 'Delete', PGUP: 'PageUp', PGDN: 'PageDown' } as Record<string, NamedKey>)[name!.toUpperCase()] ?? name!.toUpperCase();
      if (known.has(key) && !out.has(key as NamedKey)) out.set(key as NamedKey, words!.trim());
    }
  }
  return [...out].map(([key, words]) => ({ key, words }));
}

/** The old keyboard while it belongs to this visitor. Real keys go in one by one, and a phone gets buttons for the ones it does not have. */
export function OldKeys({ state }: { state: DeskState }) {
  const { t } = useWords();
  const { press, give } = state.act;
  const field = useRef<HTMLInputElement>(null);
  const [inUse, setInUse] = useState(false);
  const { screen, keyboard } = state.now.page ?? {};
  const own = useMemo(() => (screen ? offered(screenText(screen)) : []), [screen]);
  const until = keyboard?.holder === 'person' ? Date.parse(keyboard.until) : undefined;
  const left = useLeft(until);
  if (!press) return null;
  const keys = (e: KeyboardEvent) => {
    if (e.metaKey || e.nativeEvent.isComposing) return;
    const name = e.ctrlKey ? { w: 'CtrlW', Enter: 'CtrlEnter', End: 'CtrlEnd' }[e.key] : FROM_KEYBOARD[e.key] ?? e.key;
    // Tab stays with the page, so a person can always leave this field. The old program's own Tab has a button.
    if (!name || name === 'Tab' || !known.has(name)) return;
    e.preventDefault();
    press({ key: name as NamedKey });
  };
  const names = {
    Up: 'keyUp', Down: 'keyDown', Left: 'keyLeft', Right: 'keyRight',
    Enter: 'keyEnter', Tab: 'keyTab', Esc: 'keyEsc', Insert: 'keyInsert', Delete: 'keyDelete',
    PageUp: 'keyPageUp', PageDown: 'keyPageDown',
  } as const;
  const label = (key: NamedKey, words?: string) => {
    const name = key in names ? t(names[key as keyof typeof names]) : t('keyFunction');
    if (key in TURN) return name;
    // A voice command can start with the exact printed key and DOS caption.
    const legend = words ? key + ' ' + words : key;
    return name === key ? legend : legend + ', ' + name;
  };
  const button = (key: NamedKey, words?: string) => <button key={key} type="button" onClick={() => { press({ key }); field.current?.focus(); }} aria-label={label(key, words)}>{key in TURN ? <svg width="14" height="14" viewBox="0 0 7 7" shapeRendering="crispEdges" fill="currentColor" aria-hidden="true" style={{ rotate: `${TURN[key]}deg` }}><path d="M3 0h1v7H3zM2 1h3v1H2zM1 2h5v1H1z" /></svg> : <kbd>{key}</kbd>}{' '}{words && <span lang={state.form.oldLanguage}>{words}</span>}</button>;
  return (
    <div className="old-keys" data-old-keyboard data-in-use={inUse || undefined} role="group" aria-label={t('screenKeys')}>
      {/* It stays empty: every letter goes to the old program at once, and only the old screen shows it. */}
      <input
        ref={field} placeholder={t('keyboardMine')} value="" autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} aria-label={t('keyboardMine')} onKeyDown={keys} onFocus={() => setInUse(true)} onBlur={() => setInUse(false)}
        onChange={(e) => { for (const text of e.target.value) press({ text }); }}
      />
      {/* The time that is left, in real seconds. */}
      <button type="button" className="old-keys-give" onClick={give}>{t('buttonGive')}{left !== undefined && <span aria-hidden="true">{left}</span>}</button>
      {own.map(({ key, words }) => button(key, words))}
      {(['Enter', 'Esc', 'Tab'] as const).filter((k) => !own.some((o) => o.key === k)).map((k) => button(k))}
      <div>{(['Up', 'Down', 'Left', 'Right'] as const).map((k) => button(k))}</div>
    </div>
  );
}
