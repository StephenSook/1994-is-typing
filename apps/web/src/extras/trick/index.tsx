// The place for "Try to fool it" on the phone. It is only in the practice copy, and only after a first entry is saved in this browser.
// Nothing of it is fetched before that.
import { useEffect, useState } from 'react';
import type { PhoneModel } from '../../app/usePhone';

type Parts = typeof import('./Trick');
let here: Parts | undefined;

export function Trick({ phone, part }: { phone: PhoneModel; part: 'Offer' | 'Report' }) {
  const [parts, setParts] = useState(here);
  const open = phone.practising && !!phone.now.stored?.size;
  useEffect(() => {
    if (open && !here) void import('./Trick').then((m) => { here = m; setParts(m); }, () => undefined);
  }, [open, phone.moves]);
  const Part = open ? parts?.[part] : undefined;
  return Part ? <Part phone={phone} /> : null;
}
