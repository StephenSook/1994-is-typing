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
  const [hand] = useState(() => openHand(shop, wish));
  const now = useSyncExternalStore(hand.subscribe, hand.get);
  const field = useRef<HTMLInputElement>(null);
  const [width] = useSize();
  const tell = useRef({ onEnd, onBroken });
  useEffect(() => { tell.current = { onEnd, onBroken }; });
  useEffect(() => {
    const away = () => { if (document.visibilityState === 'hidden') hand.away(); };
    document.addEventListener('visibilitychange', away);
    void hand.end.then((end) => tell.current.onEnd(end));
    return () => { document.removeEventListener('visibilitychange', away); hand.close(); };
  }, [hand]);
  const { phase, place, screen } = now;
  useEffect(() => { if (phase === 'on') field.current?.focus({ preventScroll: true }); if (phase === 'broken') tell.current.onBroken(); }, [phase]);

  const onKey = (e: KeyboardEvent) => {
    // A letter arrives in the field itself, so a keyboard on glass works too. Tab stays with the page, so a person can always leave.
    if (e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing || e.key.length === 1 || e.key === 'Tab') return;
    if (hand.press(e.key, false, e.timeStamp)) e.preventDefault();
  };
  const onText = (e: ChangeEvent<HTMLInputElement>) => {
    const { value } = e.target;
    const how = (e.nativeEvent as InputEvent).inputType;
    if (value.length > 1 || (how && !['insertText', 'insertCompositionText'].includes(how))) hand.helped();
    for (const letter of value) hand.press(letter, false, e.timeStamp);
  };
  const tap = (key: string) => { hand.press(key, true); field.current?.focus({ preventScroll: true }); };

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
      <div className="vs-keys" role="group" aria-label={t('typeHere')}>
        {/* It stays empty: every letter goes to the old program at once. */}
        <input ref={field} value="" placeholder={t('typeHere')} aria-label={t('typeHere')} disabled={!on} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} onKeyDown={onKey} onChange={onText} />
        {BUTTONS.map(([key, name]) => <button key={key} type="button" disabled={!on} dir="ltr" onClick={() => tap(key)}>{name}</button>)}
      </div>
      <Counters words={t} seconds={hand.seconds} counted={() => hand.get().counted} onStop={() => void hand.stop()} />
    </section>
  );
}
