import '../../look/fonts/fonts.css';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { PhoneModel, StatusSaid } from '../../app/usePhone';
import { firstBoxes } from '../../app/reader';
import { orderOf, shownAs } from '../../app/dates';
import { isEmpty } from '../../app/entry';
import { phasesOf } from '../../app/phases';
import type { Language } from '../../words';
import { useWords } from '../../words/use';
import { InputRow } from './InputRow';
import { Note, noteFor } from './Note';
import { PlainAnswer, PlainList } from './Plain';
import { Spoken } from './Spoken';
import type { useLater } from './useLater';
import './phone.css';

// An entry has an outcome. Temporary messages about the line or machine are not outcomes.
export const results = ['saved', 'saved_at', 'undone_at', 'saved_in_browser', 'read_back', 'refused', 'conflict', 'unsure', 'set_aside', 'undone', 'dropped', 'unknown'] as const satisfies readonly StatusSaid['key'][];

interface Props { phone: PhoneModel; onLanguage: (lang: Language) => void }

/** The phone: a short form, and after Save the same rows with the answer under them. */
export function PhoneView({ phone, onLanguage }: Props) {
  const { t, draftLabel, problem } = useWords();
  const page = useRef<HTMLFormElement>(null);
  const { entry, sample, status, ask, draft } = phone;
  const { parts: later, failed } = phone.later;
  const id = entry?.id;
  const key = status?.key;
  const touched = useRef(false);
  const own = useRef<number[]>([]);
  const panes = () => [document.documentElement, page.current!];
  const remember = () => { own.current = panes().map(el => el.scrollTop); };
  const shown = useRef(new Set<string>());
  useLayoutEffect(() => {
    if (!id) return;
    touched.current = false;
    const stop = (event: Event) => {
      // Shorter rows can force the browser back to the new end of either pane.
      if (event.type !== 'scroll' || panes().some((el, i) =>
        el.scrollTop !== Math.min(own.current[i]!, el.scrollHeight - el.clientHeight))) touched.current = true;
      else remember();
    };
    const inputs = ['pointerdown', 'touchstart', 'wheel', 'keydown', 'input', 'scroll'];
    for (const event of inputs) window.addEventListener(event, stop, true);
    return () => { for (const event of inputs) window.removeEventListener(event, stop, true); };
  }, [id]);

  // Losing the connection can replace the answer, without changing the entry.
  useLayoutEffect(() => {
    const form = page.current!;
    if (id && key && results.some(result => result === key)) {
      const result = id + ':' + key;
      if (!shown.current.has(result) && !touched.current) {
        if (window.scrollY) window.scrollTo(0, 0);
        form.querySelector('.answer-say')?.scrollIntoView?.({ block: 'nearest' });
      }
      shown.current.add(result);
    }
  }, [id, key]);

  // Even a single letter can shorten a wrapped row between status changes.
  useLayoutEffect(() => { if (id && !touched.current) remember(); });

  useEffect(() => {
    const form = page.current!;
    const view = window.visualViewport;
    const show = (event: Event) => {
      // Tab can reach Save while the keyboard is still open. Never follow a button on resize.
      const field = form.querySelector<HTMLElement>('input:focus, textarea:focus, select:focus' +
        (event.type === 'focusin' && view && view.height < innerHeight ? ',[type=submit]:focus' : ''));
      if (!field) return;
      field.scrollIntoView?.({ block: 'nearest' });
      if (!view) return;
      if (view.height === innerHeight && form.scrollHeight > form.clientHeight) window.scrollTo(0, 0);
      const { top, bottom } = field.getBoundingClientRect();
      if (top < view.offsetTop) window.scrollBy(0, top - view.offsetTop);
      else if (bottom > view.offsetTop + view.height) window.scrollBy(0, bottom - view.offsetTop - view.height);
    };
    form.addEventListener('focusin', show);
    view?.addEventListener('resize', show);
    return () => {
      form.removeEventListener('focusin', show);
      view?.removeEventListener('resize', show);
    };
  }, []);

  // The button that was used goes away. The keyboard goes to what came instead: the answer, or the head of the form.
  // After "Forget everything" the page is new, and the keyboard begins at the empty form.
  const { moves } = phone;
  const seen = useRef(phone.forgotten ? -1 : moves);
  useEffect(() => {
    if (seen.current === moves) return;
    seen.current = moves;
    page.current?.querySelector<HTMLElement>(entry ? '.ph-foot' : '.ph-head h2')?.focus({ preventScroll: true });
    if (!entry) {
      page.current?.scrollTo?.({ top: 0 });
      document.documentElement.scrollTop = 0;
    }
  }, [moves, entry]);

  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => watchSize(page.current!, setCompact), []);
  // When a change in text size moves Saved before the heading, the old
  // offset into the sent rows no longer describes this part of the form.
  useLayoutEffect(() => {
    const form = page.current!;
    if (compact && !touched.current && form.querySelector('.answer[data-key=saved]')) {
      form.scrollTop = 0;
      remember();
    }
  }, [compact]);
  const asked = entry ? undefined : phone.fields.find((f) => f.key === ask.key);
  const wrong = asked && phone.checks[asked.key]?.problems[0];

  const first = compact && status?.key === 'saved';
  const tag = sample && <span className="ph-tag">{t('example')}</span>;
  const foot = (
    <footer key="foot" className="ph-foot" tabIndex={-1} role="group" aria-label={entry ? t('windowRecent') : undefined}>
        {first && tag}
        {entry && status ? (later ? <later.Answer compact={first} phone={phone} /> : <PlainAnswer compact={first} phone={phone} failed={failed} />) : (
          <>
            <Note note={noteFor(phone, t)} later={later} />
            <button type="submit" className="ph-main">{t('buttonSave')}</button>
          </>
        )}
        {entry && phone.trouble && <p className="ph-note">{t(phone.trouble)}</p>}
      </footer>
  );
  const phases = entry && !later && phasesOf(phone.now, entry.id);
  return (
    <form
      ref={page} className="ph" noValidate autoComplete="off" aria-label={t('phone')}
      onSubmit={(e: FormEvent) => { e.preventDefault(); if (!entry) phone.save(); }} onKeyDown={nextBox}
    >
      {first && foot}
      <Spoken phone={phone} wrong={wrong && problem(wrong, asked, phone.program)} />
      <header className="ph-head">
        <div>
          <h2 tabIndex={-1}>{(entry ? entry.row : draft.row) ? t('editing') : phone.form.name}</h2>
          {(phone.practising || draftLabel) && <small>{[phone.practising ? t('practiceCopy') : '', draftLabel].filter(Boolean).join(', ')}</small>}
        </div>
        {!first && tag}
        {!entry && isEmpty(draft) && <button type="button" className="ph-quiet" onClick={phone.useExample}>{t('buttonExample')}</button>}
      </header>
      {entry ? (
        <div className="ph-rows" data-many={Object.values(entry.values).filter(Boolean).length > 5 || undefined}>
          {later ? <later.SentRows phone={phone} page={page} touched={touched} /> : phone.fields.filter((f) => entry.values[f.key]).map((field) => (
            <div className="row" key={field.key}><span className="row-label">{field.label}</span>
              <span className="row-value row-still"><bdi>{shownAs(entry, field.key, phone.reader)}</bdi></span>
              {status?.key !== 'saved_at' && phases && phases.get(field.key) === 'matched' && <i className="tick" />}
              {status?.key !== 'saved_at' && phases && phases.get(field.key) === 'matched' && patternOf(phone, field.key) && (
                <p className="row-more row-pattern"><span>{t('wrote', { program: phone.old })}</span>
                  <bdi dir="ltr">{patternOf(phone, field.key)}</bdi></p>
              )}
            </div>
          ))}
        </div>
      ) : <OpenForm phone={phone} onLanguage={onLanguage} ask={ask} later={later} failed={failed} />}
      {!first && foot}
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
  return (
    <>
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

// Read the same container query that lays out the heading. A font change
// can resize the heading without resizing the viewport or the form.
function watchSize(form: HTMLElement, setCompact: (value: boolean) => void) {
  const head = form.querySelector('header')!;
  const read = () => setCompact(getComputedStyle(head).getPropertyValue('--compact') === '1');
  read();
  if (typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(read);
  observer.observe(form);
  observer.observe(head);
  return () => observer.disconnect();
}

/** How the old program wrote a box, when it put marks of its own into it. From the receipt, or else not at all. */
export function patternOf({ job, entry }: PhoneModel, key: string): string | undefined {
  const shown = job?.receipt?.fields.find((f) => f.key === key)?.shown?.trim();
  return shown && /[^\p{L}\p{N} ]/u.test(shown) && shown !== entry?.values[key]?.toUpperCase() ? shown : undefined;
}
