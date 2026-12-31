import { useState } from 'react';
import { createPortal } from 'react-dom';
import { practising } from '../app/now';
import { useClock } from '../app/useClock';
import { statusOf } from '../app/usePhone';
import { useWords } from '../words/use';
import { closingList, KEPT } from './closing';
import type { PartProps } from './Sheet';

/** The list for closing time, with each state as it is now. The printed page is the same list. */
export function Today({ phone, words }: PartProps) {
  const said = useWords();
  const { now } = phone;
  const [opened] = useState(() => Date.now());
  const at = opened + (useClock(opened) ?? 0) * 1000;
  const state = (id: string) => statusOf(now, id, said, phone.program);
  const { rows, open, oldest, short } = closingList(now, at, (id) => state(id).key === 'dropped');
  const list = (
    <>
      <p className="x-oldest" data-open={open > 0 || undefined}>{open === 0 ? words.t('allDone') : oldest === undefined ? words.t('oldestUnknown') : words.t('oldest', { age: words.age(at - oldest) })}</p>
      <table>
        <tbody>
          {rows.map(({ entry, open: waits }) => {
            const { key, title } = state(entry.id);
            return (
              <tr key={entry.id} data-key={key} data-open={waits || undefined}>
                <td>{entry.at !== undefined && <time dateTime={new Date(entry.at).toISOString()}>{new Date(entry.at).toDateString() === new Date(at).toDateString() ? words.time(entry.at) : words.day(entry.at)}</time>}</td>
                <th scope="row"><bdi>{Object.values(entry.values).find(Boolean) ?? entry.row?.key}</bdi></th>
                <td>{title}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="x-line">{words.t('onlyHere')}{short && ` ${words.t('short', { count: KEPT })}`}</p>
    </>
  );
  return (
    <div className="x-today">
      <p className="x-line">{words.day(at)}</p>
      {list}
      <button type="button" className="ph-second" onClick={() => window.print()}>{words.t('print')}</button>
      {createPortal(
        <section className="x-print" aria-hidden="true" lang={words.lang}>
          <h1>{words.t('today')}</h1>
          <p>{words.day(at)}, {words.time(at)}{practising(now) && `. ${said.t('practiceCopy')}`}</p>
          {list}
        </section>, document.body)}
    </div>
  );
}
