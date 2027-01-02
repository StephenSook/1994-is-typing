// The rows of one entry after Save, with the box that is being typed.
import { useEffect, type RefObject } from 'react';
import { shownAs } from '../../app/dates';
import { phasesOf } from '../../app/phases';
import type { PhoneModel } from '../../app/usePhone';
import { patternOf } from './PhoneView';
import { bringUp } from './bringUp';
import { SentRow } from './SentRow';

export function SentRows({ phone, page, touched }: { phone: PhoneModel; touched: RefObject<boolean>; page: RefObject<HTMLFormElement | null> }) {
  const { entry, status } = phone;
  const phases = phasesOf(phone.now, entry?.id ?? '');
  // Nobody types while the power is off, so no row is lit then.
  const now = status?.key === 'power_cut' ? undefined : [...phases].findLast(([, phase]) => phase === 'started')?.[0];
  // And "Saved at" speaks of then, so no box has the tick of now.
  const no = status?.key === 'saved_at' ? 'matched' : 'started';
  const phaseOf = (key: string) => (phases.get(key) === no && key !== now ? undefined : phases.get(key));

  // On a small phone the box being typed can be below the edge, or under the answer.
  useEffect(() => {
    const row = now && page.current?.querySelector<HTMLElement>('[data-phase="started"]');
    if (row && !touched.current) bringUp(page.current!, row);
  }, [now, page, touched]);

  return phone.fields.filter((f) => entry!.values[f.key]).map((field) => (
    <SentRow key={field.key} field={field} form={phone.form} value={shownAs(entry!, field.key, phone.reader)} phase={phaseOf(field.key)} typed={now === field.key ? phone.now.typed : undefined} pattern={patternOf(phone, field.key)} old={phone.old} />
  ));
}
