// What a person can still do with an entry that is over. A sheet over the page, with one thing in it at a time.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { provenBy, savedBy } from '../app/now';
import type { PhoneModel } from '../app/usePhone';
import { useWords } from '../words/use';
import { Aloud } from './Aloud';
import { Helper } from './Helper';
import { lostLetters } from './lost';
import { LostLetters } from './LostLetters';
import { Replay } from './Replay';
import { linesOf, useVoice } from './speech';
import { Today } from './Today';
import type { ExtraWords } from './words';
import './sheet.css';

type View = 'watch' | 'aloud' | 'helper' | 'today';
export interface PartProps { phone: PhoneModel; words: ExtraWords }

export function Sheet({ phone, words, onClose }: PartProps & { onClose: () => void }) {
  const { t, draftLabel, lang } = useWords();
  const self = useRef<HTMLDialogElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const [view, setView] = useState<View>();
  const { now, job, entry, fields } = phone;
  const voice = useVoice(lang);

  useEffect(() => { const back = document.activeElement; self.current?.showModal(); return () => { if (back instanceof HTMLElement) back.focus(); }; }, []);
  useEffect(() => { head.current?.focus(); }, [view]);

  const receipt = savedBy(now, job);
  const tape = receipt && now.tapeOf?.(entry!.id);
  const lines = receipt && voice ? linesOf(receipt, fields) : [];
  // Saved is only said when nothing is lost. So this speaks up where the page says that it could not tell.
  const lost = job && !receipt && (job.state !== 'saved' || provenBy(now, job) === 'unsure') ? lostLetters(job.receipt, fields) : [];
  // A replay goes away with its shop, and the reading with its receipt, also while they run. Neither begins again by itself.
  const shown = (view === 'watch' && !tape) || (view === 'aloud' && !lines.length) ? undefined : view;
  if (view !== shown) setView(shown);

  // The keys of the desk behind it stay asleep.
  const keys = (e: KeyboardEvent) => e.stopPropagation();
  const item = (to: View, label: string) => <li><button type="button" onClick={() => setView(to)}><span>{label}</span><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 2.5 9.5 7 5 11.5" /></svg></button></li>;
  const title = words.t(shown === 'watch' ? 'replay' : shown ?? 'title');
  return (
    <dialog className="x" ref={self} aria-labelledby="x-title" data-view={shown ?? 'menu'} onClose={onClose} onKeyDown={keys} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="x-in">
        <header>
          {shown && <button type="button" className="x-back" aria-label={words.t('back')} onClick={() => setView(undefined)}><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12.5 4 6.5 10l6 6" /></svg></button>}
          <div><h2 id="x-title" ref={head} tabIndex={-1}>{title}</h2>{draftLabel && <small>{draftLabel}</small>}</div>
          <button type="button" className="x-close" onClick={onClose}>{t('buttonClose')}</button>
        </header>
        {!shown && (
          <>
            {lost.length > 0 && <LostLetters lost={lost} fields={fields} words={words} />}
            <ul className="x-menu">
              {tape && item('watch', words.t('watch'))}
              {lines.length > 0 && item('aloud', words.t('aloud'))}
              {item('helper', words.t('helper'))}
              {item('today', words.t('today'))}
            </ul>
          </>
        )}
        {shown === 'watch' && <Replay phone={phone} words={words} tape={tape!} />}
        {shown === 'aloud' && voice && <Aloud key={JSON.stringify(lines)} lines={lines} voice={voice} words={words} />}
        {shown === 'helper' && <Helper phone={phone} words={words} />}
        {shown === 'today' && <Today phone={phone} words={words} />}
      </div>
    </dialog>
  );
}
