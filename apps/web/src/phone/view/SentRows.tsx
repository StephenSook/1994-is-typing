// The rows of one entry after Save, with the box that is being typed.
import { useEffect, type RefObject } from 'react';
import { shownAs } from '../../app/dates';
import { phasesOf } from '../../app/phases';
import type { PhoneModel } from '../../app/usePhone';
import { bringUp } from './bringUp';
import { SentRow } from './SentRow';

export function SentRows({ phone, page, touched, remember }: { remember: (top: number) => void; phone: PhoneModel; touched: RefObject<boolean>; page: RefObject<HTMLFormElement | null> }) {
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
    if (row && !touched.current) {
      const form = page.current!;
      const before = form.scrollTop;
      bringUp(form, row);
      if (before !== form.scrollTop) remember(form.scrollTop);
    }
  }, [now, page, touched, remember]);

  return phone.fields.filter((f) => entry!.values[f.key]).map((field) => (
    <SentRow key={field.key} field={field} form={phone.form} value={shownAs(entry!, field.key, phone.reader)} phase={phaseOf(field.key)} typed={now === field.key ? phone.now.typed : undefined} pattern={patternOf(phone, field.key)} old={phone.old} />
  ));
}

/** How the old program wrote a box, when it put marks of its own into it. From the receipt, or else not at all. */
function patternOf({ job, entry }: PhoneModel, key: string): string | undefined {
  const shown = job?.receipt?.fields.find((f) => f.key === key)?.shown?.trim();
  return shown && /[^\p{L}\p{N} ]/u.test(shown) && shown !== entry?.values[key]?.toUpperCase() ? shown : undefined;
}
