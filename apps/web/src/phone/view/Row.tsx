import type { Field } from '@1994/contract';
import { useId } from 'react';
import { stillToCome } from '../../desk/crossing';
import { PixelText } from '../../desk/PixelText';
import { useTextScale } from '../../desk/useSize';
import type { BoxPhase } from '../../desk/types';
import { replaceAt, twinOf } from './letters';
import { Tick } from './marks';
import type { Checked } from './types';
import { problemWords } from './words';

interface Props {
  field: Field;
  value: string;
  checked?: Checked;
  /** The field can be changed only before Save. */
  open: boolean;
  phase?: BoxPhase;
  /** The letters that are in the old box now, read from the old screen. */
  typed?: string;
  old: string;
  onChange: (value: string) => void;
}

const KEYBOARDS = { phone: 'tel', tax: 'numeric' } as const;

export function Row({ field, value, checked, open, phase, typed, old, onChange }: Props) {
  const id = useId();
  // As many old letters as fit in the row. The start slides out of view, as in any narrow box.
  const fits = useTextScale() > 1.4 ? 11 : 17;
  const problem = checked?.problems[0];
  const plainCapitals = checked?.shown === value.toUpperCase() || checked?.shown === value;
  // Before Save it says how 1994 will write it. After Save only a box that is really typed says how it was written.
  const pattern = checked && !problem && value && !plainCapitals && (open || phase === 'matched') ? checked.shown : undefined;
  const now = phase === 'started';
  const twin = problem?.code === 'letter' ? twinOf(problem.letter) : undefined;
  const numeric = field.kind === 'number' ? 'decimal' : KEYBOARDS[field.key as keyof typeof KEYBOARDS];

  return (
    <div className="row" data-phase={phase} data-problem={problem?.code} data-link={now ? 'phone' : undefined}>
      <label htmlFor={open ? id : undefined} className="row-label">{field.label}</label>
      {open ? (
        <input
          id={id} name={field.key} className="row-value" value={value} autoComplete="off" spellCheck={false} autoCapitalize="words" enterKeyHint="next"
          inputMode={numeric} required={field.box.required} aria-invalid={problem ? true : undefined} aria-describedby={problem || pattern ? `${id}-more` : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : now ? (
        <span className="row-value row-crossing">
          <PixelText text={(typed ?? '').slice(-fits)} />
          <i className="row-cursor" />
          <span className="row-rest">{stillToCome(value, typed ?? '')}</span>
        </span>
      ) : (
        <span className="row-value row-still">{value || <span className="row-none">Empty</span>}</span>
      )}
      {phase === 'matched' && <Tick label="Typed" />}
      {problem && (
        <div className="row-more row-problem" id={`${id}-more`}>
          <p>{problemWords(problem, field.label, old)}</p>
          {problem.code === 'letter' && open && (
            <div className="row-choices">
              {twin && <button type="button" onClick={() => onChange(replaceAt(value, problem.at, twin))}>Use {twin}</button>}
              <button type="button" onClick={() => onChange(replaceAt(value, problem.at, ''))}>Leave it out</button>
            </div>
          )}
        </div>
      )}
      {pattern && (
        <p className="row-more row-pattern" id={`${id}-more`}>
          <span>{phase === 'matched' ? `${old} wrote` : `${old} writes`}</span> <PixelText text={pattern} cell={8} />
        </p>
      )}
      {phase === 'changed' && typed !== undefined && <p className="row-more row-pattern"><span>{old} changed it to</span> <PixelText text={typed} cell={8} /></p>}
    </div>
  );
}
