import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type KeyboardEvent } from 'react';
import { OldGlass } from '../../desk/OldGlass';
import { useSize } from '../../desk/useSize';
import { useWords } from '../../words/use';
import { Counters } from './Counters';
import { guide } from './guide';
import { openHand, type HandEnd } from './hand';
import { Say } from './Say';
import type { Shop } from './shop';
import type { Wish } from './steps';
import type { Words } from './words';

/** The keys that a keyboard on glass does not have, with the words that stand on the old ones. */
const BUTTONS = [['Enter', 'Enter'], ['Backspace', 'Backspace'], ['Escape', 'Esc']] as const;
interface Props { shop: Shop; wish: Wish; words: Words; label: (key: string) => string; onEnd: (end: HandEnd) => void; onBroken: () => void }

/** The old program with a person at its keys. Every key goes in one by one, as from the old keyboard. */
export function HandSide({ shop, wish, words: { t }, label, onEnd, onBroken }: Props) {
  const site = useWords();
  const [hand] = useState(() => openHand(shop));
  const now = useSyncExternalStore(hand.subscribe, hand.get);
  const keys = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [width] = useSize();
  const tell = useRef({ onEnd, onBroken });
  useEffect(() => { tell.current = { onEnd, onBroken }; });
  useEffect(() => {
    document.addEventListener('visibilitychange', hand.looked);
    hand.listen(keys.current!);
    void hand.end.then((end) => tell.current.onEnd(end));
    return () => { document.removeEventListener('visibilitychange', hand.looked); hand.close(); };
  }, [hand]);
  const { phase, place, screen } = now;
  useEffect(() => { if (phase === 'on') field.current?.focus({ preventScroll: true }); if (phase === 'broken') tell.current.onBroken(); }, [phase]);

  const [out, setOut] = useState<string>();
  const onKey = (e: KeyboardEvent) => {
    // The program offers both in its last line. Alt+X ends it, and its calculator leaves torn letters here that Esc does not take away.
    // On some keyboards Alt makes another letter of the X, so the place of the key decides.
    const leads = e.key === 'F2' ? 'F2' : e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyX' ? 'Alt+X' : undefined;
    if (leads || e.key !== 'Alt') setOut(leads);
    if (leads) { e.preventDefault(); return; }
    // A letter arrives in the field itself, so a keyboard on glass works too. Tab stays with the page, so a person can always leave.
    if (e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing || e.key.length === 1 || e.key === 'Tab') return;
    if (hand.press(e.key, e.timeStamp)) e.preventDefault();
  };
  const onText = (e: ChangeEvent<HTMLInputElement>) => { for (const letter of e.target.value) hand.press(letter, e.timeStamp); };
  const tap = (key: string) => { hand.press(key); field.current?.focus({ preventScroll: true }); };

  const wide = width >= 700;
  const at = place?.box?.at;
  const near = at ? { row: at[0], col: at[1], length: at[2] } : screen && { row: screen.cursor[0], col: screen.cursor[1], length: 1 };
  const on = phase === 'on';
  return (
    <section className="vs-side" aria-label={t('hand')}>
      {on ? <Say words={t} on hint={now.hint ? guide(place, wish, t, label) : undefined} onHelp={hand.help} /> : <p className="vs-guide" role="status">{site.t('practiceStarting')}</p>}
      <div className="vs-glass">
        <OldGlass
          label={site.t('windowProgram')} lang="pt-BR" picture={on ? screen : undefined} box={on && now.hint ? at : undefined} quiet
          zoom={width >= 1560 ? 1.5 : 1} follow={wide || !near ? null : { rows: 12, near }}
        />
      </div>
      <div className="vs-keys" ref={keys} role="group" aria-label={t('typeHere')}>
        {/* It stays empty: every letter goes to the old program at once. */}
        <input ref={field} value="" placeholder={t('typeHere')} aria-label={t('typeHere')} disabled={!on} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} onKeyDown={onKey} onChange={onText} />
        {BUTTONS.map(([key, name]) => <button key={key} type="button" disabled={!on} dir="ltr" onClick={() => tap(key)}>{name}</button>)}
      </div>
      {out && <p role="status">{t('leads', { key: out })}</p>}
      <Counters words={t} seconds={hand.seconds} counted={() => hand.get().counted} onStop={() => void hand.stop()} />
    </section>
  );
}
