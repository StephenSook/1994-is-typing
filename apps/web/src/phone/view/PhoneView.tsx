import type { Form, ReceiptView, Vals } from '@1994/contract';
import '@fontsource-variable/instrument-sans/wght.css';
import { useEffect, useRef } from 'react';
import type { BoxPhase } from '../../desk/types';
import { Answer, type AnswerActions } from './Answer';
import { NoSignal } from './marks';
import { Row } from './Row';
import { nameOf, type Checked, type OldAnswer, type OldProgram, type Status } from './types';
import './phone.css';

export interface PhoneViewProps extends AnswerActions {
  form: Form;
  program: OldProgram;
  values: Vals;
  checks: Readonly<Record<string, Checked>>;
  status: Status;
  /** True once Save was tapped and the entry is on its way or done. */
  sent: boolean;
  /** Box phases of this entry, as the machine reports them. */
  phases: ReadonlyMap<string, BoxPhase>;
  /** What the old box being typed now holds, read from the old screen. */
  typed?: string;
  receipt?: ReceiptView;
  oldAnswer?: OldAnswer;
  /** Seconds since the start of the old computer was asked for, while it starts. */
  startingSeconds?: number;
  practice?: boolean;
  /** A marked example that was typed before the visitor came. It never blocks their own turn. */
  sample?: boolean;
  /** The first field the person has to fix. Shown only after a tap on Save. */
  askFor?: string;
  onChange: (key: string, value: string) => void;
  onSave: () => void;
  onExample?: () => void;
}

export function PhoneView({ form, program, values, checks, status, sent, phases, typed, receipt, oldAnswer, startingSeconds, practice, sample, askFor, onChange, onSave, onExample, ...actions }: PhoneViewProps) {
  const old = nameOf(program);
  const empty = form.fields.every((f) => !values[f.key]);
  const onlyCapitals = form.fields.every((f) => f.box.letters === 'capitals');
  const open = !sent;
  const note = practice ? 'Practice copy. It stays in this browser.'
    : status.offline && open ? 'Your phone is offline. Save still works, and it goes out later.'
      : startingSeconds !== undefined && open ? `The old computer is starting, ${startingSeconds} s so far. You can write now.`
        : undefined;

  const page = useRef<HTMLFormElement>(null);
  const now = [...phases].find(([, phase]) => phase === 'started')?.[0];

  // On a small phone the box being typed, or the answer, can be below the edge.
  useEffect(() => {
    if (sent) page.current?.querySelector(now ? '[data-phase="started"]' : '.ph-foot')?.scrollIntoView?.({ block: 'nearest' });
  }, [sent, now, status.key]);

  // After a tap on Save the first box that needs a fix takes the keyboard.
  useEffect(() => { if (askFor) page.current?.querySelector<HTMLElement>(`[name="${askFor}"]`)?.focus(); }, [askFor]);

  return (
    <form ref={page} className="ph" noValidate onSubmit={(e) => { e.preventDefault(); if (open) onSave(); }}>
      <header className="ph-head">
        <h2>{form.name}</h2>
        {sample && <span className="ph-tag">Example</span>}
        {open && empty && onExample && <button type="button" className="ph-quiet" onClick={onExample}>Use an example</button>}
      </header>
      {open && empty && <p className="ph-lead">Fill this in. The old computer types it.</p>}
      <div className="ph-rows">
        {form.fields.map((field) => {
          const checked = checks[field.key];
          // An empty field is only a problem after a tap on Save.
          const quiet = checked?.problems[0]?.code === 'required' && askFor !== field.key;
          return (
            <Row
              key={field.key} field={field} value={values[field.key] ?? ''} open={open} old={old} phase={sent ? phases.get(field.key) : undefined} typed={typed}
              checked={quiet ? undefined : checked} onChange={(value) => onChange(field.key, value)}
            />
          );
        })}
      </div>
      <footer className="ph-foot">
        {note && <p className="ph-note" data-kind={practice ? 'practice' : status.offline ? 'offline' : 'starting'}>{status.offline && !practice && <NoSignal size={18} />}{note}</p>}
        {open ? (
          <>
            {!empty && onlyCapitals && !note && <p className="ph-aside">{old} only has capitals.</p>}
            <button type="submit" className="ph-main">Save</button>
          </>
        ) : (
          <Answer status={status} program={program} receipt={receipt} oldAnswer={oldAnswer} sample={sample} {...actions} />
        )}
      </footer>
    </form>
  );
}
