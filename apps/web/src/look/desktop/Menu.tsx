import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

export interface MenuItem { key: string; label: string; checked?: boolean; hint?: string; onPick: () => void }

/** One drop-down of the menu bar. Arrow keys, Home, End and Esc work as in any menu. */
export function Menu({ label, items, open, onOpen, buttonRef }: { buttonRef?: RefObject<HTMLButtonElement | null>; label: string; items: readonly MenuItem[]; open: boolean; onOpen: (open: boolean) => void }) {
  const id = useId();
  const self = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!self.current?.contains(e.target as Node)) onOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open, onOpen]);

  useEffect(() => { if (open) self.current?.querySelectorAll<HTMLElement>('[role^=menuitem]')[at]?.focus(); }, [open, at]);

  const keys = (e: KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setAt(0); onOpen(true); }
      return;
    }
    const to = { ArrowDown: (at + 1) % items.length, ArrowUp: (at + items.length - 1) % items.length, Home: 0, End: items.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); setAt(to); }
    if (e.key === 'Escape') { e.stopPropagation(); onOpen(false); self.current?.querySelector('button')?.focus(); }
    if (e.key === 'Tab') onOpen(false);
  };

  // The entry goes away with its list, so the keyboard goes back to the button first. What was picked can then take it, and give it back.
  const pick = (item: MenuItem) => { self.current?.querySelector('button')?.focus(); item.onPick(); onOpen(false); };

  return (
    <div className="menu" ref={self} onKeyDown={keys}>
      <button ref={buttonRef} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => { setAt(0); onOpen(!open); }}>{label}</button>
      {open && (
        <div className="menu-list" role="menu" id={id} aria-label={label}>
          {items.map((item) => (
            <button key={item.key} type="button" tabIndex={-1} role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={item.checked} aria-keyshortcuts={item.hint} onClick={() => pick(item)}>
              <span>{item.label}</span>{item.hint && <kbd aria-hidden="true">{item.hint}</kbd>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
