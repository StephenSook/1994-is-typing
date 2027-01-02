// The two parts of "Try to fool it": the choice, in place of the answer, and what came of it, above the answer.
// Save here is the Save of the phone. The entry goes the way of every other one, and the phone says what it says of every other one.
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { exampleFor } from '../../app/example';
import { isEmpty } from '../../app/entry';
import { firstBoxes } from '../../app/reader';
import type { PhoneModel } from '../../app/usePhone';
import { PixelText } from '../../desk/PixelText';
import type { Finding, Report as Result, Trick, Tricks } from '../../local/tricks';
import { Cross } from '../../phone/view/marks';
import { useWords } from '../../words/use';
import { useTrickWords, type Words } from './words';
import './trick.css';

const WAYS: readonly Trick[] = ['byte', 'gone', 'old', 'power'];
const none = () => () => undefined;

/** The tricks of the practice copy that is open now. The line to the cloud has none. */
function useTricks({ run, now }: PhoneModel) {
  const [tricks, setTricks] = useState<Tricks>();
  useEffect(() => {
    let left = false;
    void run(async (line) => line.tricks).then((found) => { if (!left) setTricks(found); });
    return () => { left = true; };
  }, [run, now.shopId]);
  return tricks;
}

export function Offer({ phone }: { phone: PhoneModel }) {
  const { lang } = useWords();
  const { t } = useTrickWords(lang);
  const tricks = useTricks(phone);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const back = useRef(false);
  const sent = useCallback(() => setOpen(false), []);
  useEffect(() => { if (!open && back.current) { back.current = false; button.current?.focus(); } }, [open]);
  // The phone could not keep the entry. Then the trick must not wait for another one.
  const { trouble } = phone;
  useEffect(() => { if (trouble) tricks?.arm(undefined); }, [trouble, tricks]);
  // Words that wait in the form are the visitor's own. They are not used for this, and not thrown away either.
  if (!tricks || phone.status?.key !== 'saved_in_browser' || (!open && !isEmpty(phone.draft))) return null;
  if (!open) return <button ref={button} type="button" className="ph-quiet trick-open" onClick={() => setOpen(true)}>{t('open')}</button>;
  return <Choice phone={phone} tricks={tricks} onSent={sent} onBack={() => { back.current = true; setOpen(false); }} />;
}

function Choice({ phone, tricks, onSent, onBack }: { phone: PhoneModel; tricks: Tricks; onSent: () => void; onBack: () => void }) {
  const { t: say, lang } = useWords();
  const { t } = useTrickWords(lang);
  const id = useId();
  const [way, setWay] = useState<Trick>('byte');
  const [going, setGoing] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  // Another person than the last time. Only the first boxes, so it does not take long.
  const [values] = useState(() => exampleFor(phone.form, firstBoxes(phone.fields), phone.now.stored?.size ?? 0, phone.reader));
  useEffect(() => {
    head.current?.focus({ preventScroll: true });
    head.current?.closest('.ph')?.scrollTo?.({ top: 0 });
  }, []);

  const { draft, save } = phone;
  // The words are in the form now, so the Save of the phone finds them there.
  const ready = going && !isEmpty(draft);
  const once = useRef(false);
  useEffect(() => { if (ready && !once.current) { once.current = true; save(); onSent(); } }, [ready, save, onSent]);

  const go = () => {
    if (going) return;
    tricks.arm(way);
    setGoing(true);
    // The answer on the phone stays until Save has taken the words. This choice stands in it, and the first time it is the answer of the example.
    phone.fill(values, [], true);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onBack(); }
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); go(); }
  };
  return (
    <div className="trick-choice" role="group" aria-labelledby={id} onKeyDown={onKeyDown}>
      <div>
        <h2 id={id} ref={head} tabIndex={-1}>{t('open')}</h2>
        <p className="answer-line">{t('lead', { name: values[phone.fields[0]!.key] ?? '' })}</p>
      </div>
      <div className="trick-ways" role="radiogroup" aria-labelledby={id}>
        {WAYS.map((one) => (
          <label key={one}>
            <input type="radio" name={id} value={one} checked={way === one} onChange={() => setWay(one)} />
            <span>{t(one)}</span>
          </label>
        ))}
      </div>
      <button type="button" className="ph-main" disabled={going} onClick={go}>{say('buttonSave')}</button>
      <button type="button" className="ph-quiet" onClick={onBack}>{t('back')}</button>
    </div>
  );
}

/** A byte as the file has it: its number, and the letter it stands for. */
const byteText = (byte: number) => `${byte.toString(16).toUpperCase().padStart(2, '0')} ${byte > 32 && byte < 127 ? String.fromCharCode(byte) : ' '}`.trimEnd();

function found(finding: Finding, t: Words['t']) {
  switch (finding.by) {
    case 'field': return t('field', { found: finding.found, asked: finding.asked });
    case 'missing': return t('missing');
    case 'old': return t('row', { row: finding.row });
    case 'program': return t('program');
    case 'cut': return t('nothing');
    case 'check': return t('check');
  }
}

/** What was done to this entry and what found it. It says nothing before that has really happened. */
export function Report({ phone }: { phone: PhoneModel }) {
  const { lang } = useWords();
  const { t } = useTrickWords(lang);
  const tricks = useTricks(phone);
  const report = useSyncExternalStore(tricks?.subscribe ?? none, () => tricks?.get());
  if (!report || report.id !== phone.entry?.id) return null;
  return <Told report={report} again={!['unsure', 'set_aside'].includes(phone.job?.state ?? '')} t={t} label={(key) => phone.form.fields.find((f) => f.key === key)?.label ?? key} />;
}

/** `again`: the entry goes on by itself. When a person has to decide first, nothing is typed again yet. */
function Told({ report: { trick, state, change, box, finding }, again, t, label }: { report: Result; again: boolean; t: Words['t']; label: (key: string) => string }) {
  return (
    <section className="trick-told" data-state={state} aria-label={t('open')}>
      <h3>{t(trick)}</h3>
      <div className="trick-news" aria-live="polite">
        {state === 'ready' && <p>{t('soon')}</p>}
        {change && (
          <div className="trick-change">
            <p>{change.count === 1 ? t('at', { at: change.at + 1, file: change.file }) : t('out', { n: change.count, file: change.file })}</p>
            {change.from !== undefined && change.to !== undefined && (
              <div className="trick-bytes" dir="ltr">
                <span className="sr-only">{t('before')}: </span><PixelText text={byteText(change.from)} colour="#ffffff" cell={12} />
                <svg width="22" height="14" viewBox="0 0 22 14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M1 7h18M13 1.5 19 7l-6 5.5" /></svg>
                <span className="sr-only">{t('after')}: </span><PixelText text={byteText(change.to)} colour="#ffe23d" cell={12} />
              </div>
            )}
          </div>
        )}
        {box && <p>{t('cut', { label: label(box) })}</p>}
        {finding && <p className="trick-found"><Cross size={20} /><span>{found(finding, t)}</span></p>}
        {finding && again && <p>{t('again')}</p>}
        {state === 'through' && <p className="trick-found"><Cross size={20} /><span>{t('through')}</span></p>}
      </div>
    </section>
  );
}
