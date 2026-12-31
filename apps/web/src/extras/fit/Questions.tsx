import type { Key, Words } from '../../setup/words';
import { LETTERS, QUESTIONS, type Asked, type Letters } from './rules';
import type { Answers } from './verdict';

const ASK: Record<Asked, Key> = { screen: 'qScreen', key: 'qKey', pcs: 'qPcs', own: 'qOwn', job: 'qJob', years: 'qYears' };

export function Questions({ words: { t, language }, answers, onAnswer }: { words: Words; answers: Answers; onAnswer: (next: Partial<Answers>) => void }) {
  return (
    <div className="questions">
      {(Object.keys(ASK) as Asked[]).map((point) => (
        <fieldset key={point} data-point={point}>
          <legend>{t(ASK[point])}</legend>
          <div className="choices">
            {QUESTIONS[point].map((value) => (
              <label key={value}>
                <input type="radio" name={point} value={value} checked={answers[point] === value} onChange={() => { onAnswer({ [point]: value }); }} />
                <span>{t(value)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <label className="field">
        <span>{t('qLetters')}</span>
        <select value={answers.letters ?? ''} onChange={(e) => { onAnswer({ letters: e.target.value as Letters }); }}>
          <option value="" disabled>{t('choose')}</option>
          {(Object.keys(LETTERS) as Letters[]).map((code) => <option key={code} value={code}>{code === 'other' ? t('other') : language(code)}</option>)}
        </select>
      </label>
    </div>
  );
}
