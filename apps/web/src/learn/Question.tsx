import { oldWords } from '../words';
import { given } from './given';
import type { State } from './state';
import type { Words } from './words';

/** What the old program asked and no rule may answer. A person does, and then it learns on. */
export function Question({ s, words: { t }, onAnswer }: { s: State; words: Words; onAnswer: (letter: string) => void }) {
  const { question } = s;
  const box = question && s.boxes.find((b) => b.key === question.box);
  if (!question || !box) return null;
  return (
    <section className="question" aria-labelledby="h-question">
      <h2 id="h-question">{t('question')}</h2>
      <p>{t('questionWhy', { value: question.value, label: box.label })}</p>
      <p className="old" {...oldWords(given.language)} dir="ltr">{question.text.split(' / ').at(-1)}</p>
      <p className="answers">{question.answers.map((a) => <button key={a} type="button" onClick={() => onAnswer(a)}>{t('press', { letter: a })}</button>)}</p>
    </section>
  );
}
