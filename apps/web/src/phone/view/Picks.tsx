// The parts of a box that the first form does not have: a list to pick from, and another letter to take.
import type { Field, Form } from '@1994/contract';
import type { AriaAttributes } from 'react';
import { yesOrNo } from '../../app/yesOrNo';
import { useWords } from '../../words/use';
import type { Noted } from './Note';
import { takes } from '../rules';
import { replaceAt, twinOf } from './letters';

interface Props { id: string; field: Field; form: Pick<Form, 'oldLanguage'>; value: string; says: AriaAttributes; onChange: (value: string) => void }

export function Picks({ id, field, form, value, says, onChange }: Props) {
  const { t } = useWords();
  const { box, key } = field;
  const choices = box.choices!;
  return choices.length <= 3 ? (
    <div className="row-value row-picks" role="radiogroup" aria-labelledby={`${id}-label`} aria-required={box.required} {...says}>
      {choices.map((choice) => {
        const word = yesOrNo(choice, field, form);
        return (
          <label key={choice}>
            {/* A second tap on the same one takes it back, when the box may stay empty. */}
            <input type="radio" name={key} value={choice} checked={value === choice} onChange={() => onChange(choice)} onClick={() => { if (value === choice && !box.required) onChange(''); }} />
            <span>{word ? t(word) : choice}</span>
          </label>
        );
      })}
    </div>
  ) : (
    <select id={id} name={key} className="row-value" value={value} aria-required={box.required} {...says} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('empty')}</option>
      {choices.map((choice) => <option key={choice}>{choice}</option>)}
    </select>
  );
}

/** The old program does not have this letter. A plain one in its place, when this box takes that one, or none. */
export function OtherLetter({ field, form, value, at, letter, onChange }: { field: Field; form: Pick<Form, 'text'>; value: string; at: number; letter: string; onChange: (value: string) => void }) {
  const { t } = useWords();
  const other = twinOf(letter);
  const twin = other && takes(field, form.text)(other) ? other : undefined;
  return (
    <div className="row-choices">
      {twin && <button type="button" onClick={() => onChange(replaceAt(value, at, twin))}>{t('buttonUse', { letter: twin })}</button>}
      <button type="button" onClick={() => onChange(replaceAt(value, at, ''))}>{t('buttonOmit')}</button>
    </div>
  );
}

export function Both({ rows }: { rows: Noted['both'] }) {
  const { t } = useWords();
  return rows?.map(({ key, label, theirs, mine }) => (
    <span key={key} className="both"><strong>{label}</strong><span>{t('found')}<bdi>{theirs || '-'}</bdi></span><span>{t('yours')}<bdi>{mine || '-'}</bdi></span></span>
  ));
}
