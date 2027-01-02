import type { Field, Form } from '@1994/contract';
import { useId } from 'react';
import { dateTyped, keysFor, latinDigits, type Order } from '../../app/reader';
import { input } from '../../words';
import { useWords } from '../../words/use';
import type { Checked } from '../rules';

interface Props {
  field: Field;
  form: Pick<Form, 'oldLanguage' | 'text'>;
  value: string;
  checked?: Checked;
  /** The problem in words, when there is one to show now. */
  problem?: string;
  /** The page says the problem aloud at this moment, so the box does not say it a second time. */
  spoken?: boolean;
  /** What this one is called in a sentence: its year, or its name. */
  old: string;
  order: Order;
  last: boolean;
  /** A pasted message was not clear about this box. */
  unsure?: boolean;
  /** The parts that come after the first screen: the letters of the old program, and a plain letter to offer. Until then the words are plain. */
  later: typeof import('./later') | undefined;
  onChange: (value: string) => void;
}

/** One box of the form while it can still be changed. */
export function InputRow({ field, form, value, checked, problem, spoken, old, order, last, unsure, later, onChange }: Props) {
  const { t } = useWords();
  const id = useId();
  const more = `${id}-more`;
  const { box, key, kind, label } = field;
  const first = checked?.problems[0];
  const letter = problem && first?.code === 'letter' ? first : undefined;
  // Say how the old program will write it, but only when that is more than capitals.
  const other = checked && !first && value && checked.shown !== value && checked.shown !== value.toUpperCase() ? checked.shown : undefined;
  const says = { 'aria-invalid': problem ? true : undefined, 'aria-describedby': (problem && !spoken) || other || field.hint ? more : undefined } as const;

  // No `required` of the browser: it calls an empty box wrong before anybody typed, and a screen reader says so. Our own check speaks after Save.
  // Until the later parts are here a box with a list takes the same words from the keyboard, and the check knows the list.
  const control = box.choices && later ? <later.Picks {...{ id, field, form, value, says, onChange }} /> : (
    <input
      id={id} name={key} className="row-value" value={value} {...input} {...says} autoComplete="off" spellCheck={false} autoCapitalize="words" enterKeyHint={last ? 'done' : 'next'}
      inputMode={keysFor(field)} aria-required={box.required} placeholder={kind === 'date' ? sampleDate(order) : undefined}
      onChange={(e) => onChange(kind === 'date' ? dateTyped(value, latinDigits(e.target.value), order) : latinDigits(e.target.value))}
    />
  );

  return (
    <div className="row" data-open="" data-field={key} data-problem={problem ? first?.code : undefined} data-unsure={unsure || undefined}>
      <label id={`${id}-label`} htmlFor={later && box.choices && box.choices.length <= 3 ? undefined : id} className="row-label">{label}</label>
      {control}
      {problem ? (
        <div className="row-more row-problem" id={more}>
          <p>{problem}</p>
          {letter && later && <later.OtherLetter field={field} form={form} value={value} at={letter.at} letter={letter.letter} onChange={onChange} />}
        </div>
      ) : other ? (
        <p className="row-more row-pattern" id={more}>
          {/* A date is shown with its month as a word, so nobody reads the day as the month. */}
          {kind === 'date' ? <strong>{other}</strong> : <><span>{t('preview', { program: old })}</span> {later ? <later.PixelText text={other} cell={8} /> : <bdi dir="ltr">{other}</bdi>}</>}
        </p>
      ) : field.hint && <p className="row-more row-pattern" id={more}>{field.hint}</p>}
    </div>
  );
}

const sampleDate = (order: Order) => [...order].map((k) => ({ d: '31', m: '12', y: '1994' })[k]).join('/');
