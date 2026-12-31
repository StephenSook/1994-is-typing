import { useEffect, useRef } from 'react';

export type DeskKey = 'Escape' | 'm' | 'z' | 't' | 'n';

/** Single keys for the desk. They sleep while a field, a question, a menu or the old keyboard is in use. */
export function useKeys(on: boolean, act: Partial<Record<DeskKey, () => void>>) {
  const latest = useRef(act);
  useEffect(() => { latest.current = act; });
  useEffect(() => {
    if (!on) return;
    const press = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const from = e.target instanceof Element ? e.target : null;
      const key = e.key === 'Escape' ? 'Escape' : e.key.toLowerCase();
      if (from?.closest('input, textarea, select, [contenteditable], [role=alertdialog], [role=menu], [data-old-keyboard]')) return;
      latest.current[key as DeskKey]?.();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [on]);
}
