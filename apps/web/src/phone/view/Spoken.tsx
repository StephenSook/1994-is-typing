import { useEffect, useRef, useState } from 'react';
import type { PhoneModel } from '../../app/usePhone';
import { oldWords } from '../../words';
import { useWords } from '../../words/use';
import { noteFor } from './Note';

/** A code such as strange_screen is for us. Everything else is what the old program really said. It stands on its screen, so only those who may see that read it. */
export const oldSaid = ({ status, job, now }: PhoneModel) => (now.sees && status?.key === 'refused' && job?.reason && !/^[a-z0-9_]+$/.test(job.reason) ? job.reason : undefined);

interface Words { text: string; old?: string; /** Another tap on Save: the same words are said again. */ n?: number }
/** The keyboard moves at the same moment as most words change, and a screen reader then speaks of the keyboard and forgets the words. So they come a moment later. */
const AFTER = 250;
/** And they stay until they are heard. Of what came and went in the meantime only the newest is said. */
const STAYS = 1000;

/** The one place for what a screen reader has to say about the phone. It is there from the start and never goes, whatever takes the place of what else. */
export function Spoken({ phone, wrong }: { phone: PhoneModel; wrong?: string }) {
  const { t } = useWords();
  const { entry, sample, status, trouble, ask } = phone;
  const note = entry ? undefined : noteFor(phone, t);
  const words: Words = entry && status
    ? { text: [trouble && t(trouble), sample && t('example'), status.title, status.why, status.more, status.link].filter(Boolean).join('. '), old: oldSaid(phone) }
    : wrong ? { text: wrong, n: ask.n } : { text: [note?.title, note?.more, ...(note?.both ?? []).flatMap((b) => [b.label, `${t('found')} ${b.theirs || '-'}`, `${t('yours')} ${b.mine || '-'}`]), note?.also].filter(Boolean).join('. ') };
  const [said, setSaid] = useState(words);
  const since = useRef(0);
  const { text, old, n } = words;
  const same = said.text === text && said.old === old && said.n === n;
  useEffect(() => {
    if (same) return;
    const timer = setTimeout(() => { since.current = performance.now(); setSaid({ text, old, n }); }, Math.max(AFTER, since.current + STAYS - performance.now()));
    return () => clearTimeout(timer);
  }, [same, text, old, n]);
  return (
    <div className="sr-only" role="status">
      {said.text && <p key={said.n}>{said.text}{said.old && <>. <span {...oldWords(phone.form.oldLanguage)}>{said.old}</span></>}</p>}
    </div>
  );
}
