import '../../look/fonts/fonts.css';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { PhoneModel } from '../../app/usePhone';
import { firstBoxes } from '../../app/reader';
import { orderOf, shownAs } from '../../app/dates';
import { isEmpty } from '../../app/entry';
import { settled } from '../../app/now';
import type { Language } from '../../words';
import { useWords } from '../../words/use';
import { InputRow } from './InputRow';
import { Note, noteFor } from './Note';
import { PlainAnswer, PlainList } from './Plain';
import { useLater } from './useLater';
import './phone.css';

interface Props { phone: PhoneModel; onLanguage: (lang: Language) => void }

/** The phone: a short form, and after Save the same rows with the answer under them. */
export function PhoneView({ phone, onLanguage }: Props) {
  const { t, draftLabel } = useWords();
  const page = useRef<HTMLFormElement>(null);
  const { entry, sample, status, phases, ask, draft } = phone;
  const { parts: later, failed } = useLater(phone.moves);
  // Nobody types while the power is off, so no row is lit then.
  const now = status?.key === 'power_cut' ? undefined : [...phases].findLast(([, phase]) => phase === 'started')?.[0];

  const phaseOf = (key: string) => (phases.get(key) === 'started' && key !== now ? undefined : phases.get(key));

  // On a small phone the box being typed can be below the edge, or under the answer.
  useEffect(() => {
    const row = now && page.current?.querySelector<HTMLElement>('[data-phase="started"]');
    if (row) later?.bringUp(page.current!, row);
  }, [now, later]);

  // When all is typed the person sees the entry from its start again.
  const over = settled(phone.job);
  useEffect(() => { if (over) page.current?.scrollTo?.({ top: 0 }); }, [over]);

  // The button that was used goes away. The keyboard goes to what came instead: the answer, or the head of the form.
  // After "Forget everything" the page is new, and the keyboard begins at the empty form.
  const { moves } = phone;
  const seen = useRef(phone.forgotten ? -1 : moves);
  useEffect(() => {
    if (seen.current === moves) return;
    seen.current = moves;
    page.current?.querySelector<HTMLElement>(entry ? '.ph-foot' : '.ph-head h2')?.focus({ preventScroll: true });
    page.current?.scrollTo?.({ top: 0 });
  }, [moves, entry]);

  return (
    <form
      ref={page} className="ph" noValidate autoComplete="off" aria-label={t('phone')}
      onSubmit={(e: FormEvent) => { e.preventDefault(); if (!entry) phone.save(); }} onKeyDown={nextBox}
    >
      <header className="ph-head">
        <div>
          <h2 tabIndex={-1}>{(entry ? entry.row : draft.row) ? t('editing') : phone.form.name}</h2>
          {(phone.practising || draftLabel) && <small>{[phone.practising ? t('practiceCopy') : '', draftLabel].filter(Boolean).join(', ')}</small>}
        </div>
        {sample && <span className="ph-tag">{t('example')}</span>}
        {!entry && isEmpty(draft) && <button type="button" className="ph-quiet" onClick={phone.useExample}>{t('buttonExample')}</button>}
      </header>
      {entry ? (
        <div className="ph-rows" data-many={Object.values(entry.values).filter(Boolean).length > 5 || undefined}>
          {phone.fields.filter((f) => entry.values[f.key]).map((field) => (later ?
            <later.SentRow key={field.key} field={field} form={phone.form} value={shownAs(entry, field.key, phone.reader)} phase={phaseOf(field.key)} typed={now === field.key ? phone.now.typed : undefined} pattern={patternOf(phone, field.key)} old={phone.old} />
            : <div key={field.key} className="row"><span className="row-label">{field.label}</span><span className="row-value"><bdi>{shownAs(entry, field.key, phone.reader)}</bdi></span></div>
          ))}
        </div>
      ) : <OpenForm phone={phone} onLanguage={onLanguage} ask={ask} later={later} failed={failed} />}
      {/* A name of its own, so the same words are heard each time that the keyboard comes here. Without one a screen reader makes them up from what is inside. */}
      <footer className="ph-foot" tabIndex={-1} role="group" aria-label={entry ? t('windowRecent') : undefined}>
        {entry && status ? (later ? <later.Answer phone={phone} /> : <PlainAnswer phone={phone} failed={failed} />) : (
          <>
            <Note note={noteFor(phone, t)} />
            <button type="submit" className="ph-main">{t('buttonSave')}</button>
          </>
        )}
        {entry && phone.trouble && <p className="ph-note" role="alert">{t(phone.trouble)}</p>}
      </footer>
    </form>
  );
}

function OpenForm({ phone, onLanguage, ask, later, failed }: Props & { ask: PhoneModel['ask']; later: ReturnType<typeof useLater>['parts']; failed?: boolean }) {
  const { t, problem, number } = useWords();
  const [open, setOpen] = useState(false);
  const { fields, checks, draft } = phone;
  const first = firstBoxes(fields);
  // A box behind "More" that needs a fix is never hidden, and filled ones are counted on the button.
  const rest = fields.filter((f) => !first.includes(f));
  const more = open || !!draft.row || rest.some((f) => ask.key === f.key || draft.unsure.includes(f.key) || !!(draft.values[f.key] && checks[f.key]?.problems.length));
  const filled = more ? 0 : rest.filter((f) => draft.values[f.key]).length;
  const seen = more ? fields : first;
  const rows = useRef<HTMLDivElement>(null);
  // After a tap on Save the first box that needs a fix takes the keyboard.
  useEffect(() => { if (ask.key) rows.current?.querySelector<HTMLElement>(`[name="${ask.key}"]`)?.focus(); }, [ask]);
  const asked = fields.find((f) => f.key === ask.key);
  const wrong = asked && checks[asked.key]?.problems[0];
  return (
    <>
      {/* It is there before the tap on Save, because only then a screen reader says what comes into it. A new piece for each tap, so it is said each time. */}
      <div className="sr-only" role="status">{wrong && <p key={ask.n}>{problem(wrong, asked, phone.program)}</p>}</div>
      <div className="ph-rows" ref={rows}>
        {seen.map((field, i) => {
          const checked = checks[field.key];
          const issue = checked?.problems[0];
          // An empty box is only a problem after a tap on Save, and so is a date that is still being written.
          const quiet = issue && ask.key !== field.key && !['letter', 'length'].includes(issue.code);
          return (
            <InputRow
              key={field.key} field={field} form={phone.form} value={draft.values[field.key] ?? ''} old={phone.old} order={orderOf(draft, field, phone.reader)} last={i === seen.length - 1} later={later} unsure={draft.unsure.includes(field.key)}
              checked={quiet ? undefined : checked} spoken={ask.key === field.key} problem={issue && !quiet ? problem(issue, field, phone.program) : undefined} onChange={(value) => phone.change(field.key, value)}
            />
          );
        })}
      </div>
      <button type="button" className="ph-more" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{t('buttonMore')}{filled > 0 && <b>{number(filled)}</b>}</span>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d={open ? 'M2.5 9 7 4.5 11.5 9' : 'M2.5 5 7 9.5 11.5 5'} /></svg>
      </button>
      {open && later && <later.Extras phone={phone} onLanguage={onLanguage} />}
      {later ? <later.LastJobs phone={phone} /> : failed && <PlainList phone={phone} />}
    </>
  );
}

/** Next on the phone's keyboard, and Enter, go to the next box. In the last one they save. */
function nextBox(e: KeyboardEvent<HTMLFormElement>) {
  const from = e.target;
  if (e.key !== 'Enter' || e.defaultPrevented || !(from instanceof HTMLInputElement) || !from.closest('.ph-rows')) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('.ph-rows input, .ph-rows select')];
  const next = all[all.indexOf(from) + 1];
  if (!next) return;
  e.preventDefault();
  next.focus();
}

/** How the old program wrote a box, when it put marks of its own into it. From the receipt, or else not at all. */
function patternOf({ job, entry }: PhoneModel, key: string): string | undefined {
  const shown = job?.receipt?.fields.find((f) => f.key === key)?.shown?.trim();
  return shown && /[^\p{L}\p{N} ]/u.test(shown) && shown !== entry?.values[key]?.toUpperCase() ? shown : undefined;
}
