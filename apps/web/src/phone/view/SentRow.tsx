import type { Field, Form } from '@1994/contract';
import { yesOrNo } from '../../app/yesOrNo';
import { stillToCome } from '../../desk/crossing';
import { PixelText } from '../../desk/PixelText';
import type { BoxPhase } from '../../desk/types';
import { useTextScale } from '../../desk/useSize';
import { useWords } from '../../words/use';
import { Tick } from './marks';

interface Props {
  field: Field;
  form: Pick<Form, 'oldLanguage'>;
  value: string;
  phase?: BoxPhase;
  /** How the old program writes it, when that is more than capitals. */
  pattern?: string;
  /** The letters that are in the old box now, read from the old screen. */
  typed?: string;
  old: string;
}

/** One box after Save: closed, being typed in 1994, or typed. */
export function SentRow({ field, form, value, phase, pattern, typed = '', old }: Props) {
  const { t } = useWords();
  // As many old letters as fit in the row. The start slides out of view, as in any narrow box.
  const fits = useTextScale() > 1.4 ? 11 : 17;
  const now = phase === 'started';
  const word = field.box.choices && yesOrNo(value, field, form);
  return (
    <div className="row" data-field={field.key} data-phase={phase} data-link={now ? 'phone' : undefined}>
      <span className="row-label">{field.label}</span>
      {now ? (
        <span className="row-value row-crossing" dir="ltr">
          <PixelText text={typed.slice(-fits)} />
          <i className="row-cursor" />
          <span className="row-rest">{stillToCome(value, typed)}</span>
        </span>
      ) : <span className="row-value row-still"><bdi>{word ? t(word) : value}</bdi></span>}
      {phase === 'matched' && <Tick label={t('typed')} />}
      {phase === 'matched' && pattern && <p className="row-more row-pattern"><span>{t('wrote', { program: old })}</span> <PixelText text={pattern} cell={8} /></p>}
      {phase === 'changed' && typed && <p className="row-more row-pattern"><span>{t('changed', { program: old })}</span> <PixelText text={typed} cell={8} /></p>}
    </div>
  );
}
