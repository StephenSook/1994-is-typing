// The line that says the next step, when the person asks for it. It knows the place and the card, and nothing else.
import { BOXES, keysFor, shownFor } from '../../local/sccv';
import { fills, type FormStep, type Place, type Wish } from './steps';
import type { Words } from './words';

export function guide(place: Place | undefined, wish: Wish, t: Words['t'], label: (key: string) => string): string {
  if (!place) return '';
  if (place.at !== 'box') return t(place.at, { number: wish.number });
  const { box } = place;
  const name = { label: label(box.key) };
  const value = keysFor(box, wish.values[box.key]!);
  // For an empty box with a pattern our machine types spaces. A person goes past it.
  if (!value.trim()) return t('empty', name);
  // Where the program writes the marks by itself, only the letters between them are typed.
  const shown = box.pattern ? value : shownFor(box, wish.values[box.key]!);
  return t(fills(box, wish) ? 'full' : 'box', { ...name, value: shown });
}

/** The same for the form. `say` has the words of its two buttons. */
export function formGuide(step: FormStep, t: Words['t'], label: (key: string) => string, say: { more: string; save: string }): string {
  if (step.at !== 'box') return t('tap', { label: say[step.at] });
  const box = BOXES.find((b) => b.key === step.key)!;
  return t('put', { label: label(step.key), value: shownFor(box, step.value) || t('nothing') });
}
