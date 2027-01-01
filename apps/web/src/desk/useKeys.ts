import { useEffect, useRef } from 'react';

export type DeskKey = 'Escape' | 'm' | 'z' | 't' | 'n';

/** Single keys for the desk. They sleep while a field, a question, a menu or the old keyboard is in use.
 *  `letters` false switches the letters off. Esc is no letter: it always leads back. */
export function useKeys(letters: boolean, act: Partial<Record<DeskKey, () => void>>) {
  const latest = useRef(act);
  useEffect(() => { latest.current = act; });
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      // Also when the keyboard is on nothing, after a press beside the question.
      if (document.querySelector('[role=alertdialog]')) return;
      const from = e.target instanceof Element ? e.target : null;
      const key = e.key === 'Escape' ? 'Escape' : e.key.toLowerCase();
      if (key !== 'Escape' && !letters) return;
      if (from?.closest('input, textarea, select, [contenteditable], [role=menu], [data-old-keyboard]')) return;
      latest.current[key as DeskKey]?.();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [letters]);
}
