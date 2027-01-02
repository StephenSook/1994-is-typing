import type { Form } from '@1994/contract';
import { useWords } from '../../words/use';
import type { Comparison, Difference } from './moments';
import type { useSay } from './useSay';

interface Props { found: Comparison; older: number; newer: number; form: Form; say: ReturnType<typeof useSay> }

/** The sign in front says the same as the word. No meaning hangs on a colour. */
const SIGNS = { new: ['+', 'isNew'], gone: ['-', 'isGone'], changed: ['=', 'isChanged'] } as const satisfies Partial<Record<Difference['what'], unknown>>;

/** What is different between two copies, box by box. What is not known is said, and never filled in. */
export function Differences({ found, older, newer, form, say }: Props) {
  const { t, list } = useWords();
  const copy = (n: number) => say('copy', { n });
  const { entries, unclear, unknown } = found;
  if (unknown.length || unclear.length) {
    return (
      <div className="hist-diff">
        {unknown.length > 0 && <p>{say('unknown', { list: list(unknown.map(([from, to]) => (from === to ? copy(from) : `${copy(from)} - ${copy(to)}`))) })}</p>}
        {unclear.length > 0 && <p>{say('unclear', { list: list(unclear.map((m) => `${copy(m.rev)} (${say(m.kind)})`)) })}</p>}
      </div>
    );
  }
  if (!entries.length) return <p className="hist-diff">{say('none')}</p>;
  const label = (key: string) => form.fields.find((f) => f.key === key)?.label ?? key;
  const cell = (text: string) => (text ? <bdi>{text}</bdi> : null);
  return (
    <div className="hist-diff">
      {entries.map((e) => {
        const [sign, word] = e.what === 'unsure' ? ['?', t('unsure')] : [SIGNS[e.what][0], say(SIGNS[e.what][1])];
        return (
          <section key={e.id}>
            <h4><span aria-hidden="true">{sign}</span>{word}{e.title && <>: <bdi>{e.title}</bdi></>}</h4>
            {e.boxes.length > 0 && <table>
              <thead><tr><th scope="col">{say('box')}</th>{e.what !== 'new' && <th scope="col">{copy(older)}</th>}{e.what !== 'gone' && <th scope="col">{copy(newer)}</th>}</tr></thead>
              <tbody>{e.boxes.map((b) => <tr key={b.key}><th scope="row">{label(b.key)}</th>{e.what !== 'new' && <td>{cell(b.before)}</td>}{e.what !== 'gone' && <td>{cell(b.after)}</td>}</tr>)}</tbody>
            </table>}
            {e.same > 0 && <p>{say('otherBoxes', { n: e.same })}</p>}
            {e.hidden && <p>{say('hidden')}</p>}
          </section>
        );
      })}
    </div>
  );
}
