import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { practising } from '../app/now';
import { useClock } from '../app/useClock';
import { statusOf } from '../app/usePhone';
import { useWords } from '../words/use';
import { closingList, nameIn, phoneZone, sameDay } from './closing';
import type { PartProps } from './Sheet';

/** The list for closing time, with each state as it is now. The printed page is the same list. */
export function Today({ phone, words }: PartProps) {
  const said = useWords();
  const { now } = phone;
  const [opened] = useState(() => Date.now());
  const at = opened + (useClock(opened) ?? 0) * 1000;
  const state = (id: string) => statusOf(now, id, said, phone.program);
  const [zone] = useState(phoneZone);
  const { rows, open, unknown, oldest, short } = closingList(now, at, zone, (id) => state(id).key);

  // The machine speaks only about its last entries. What it left out is asked of the database, once for each list that is opened.
  const { run } = phone;
  const [asked] = useState(() => unknown.filter((id) => now.mine.some((e) => e.id === id && e.taken)));
  useEffect(() => {
    if (asked.length) void run((line) => Promise.all(asked.map((id) => line.read(id).catch((error: unknown) => { console.warn(error); }))));
  }, [asked, run]);
  const list = (
    <>
      {open > 0 && <p className="x-oldest" data-open>{oldest === undefined ? words.t('oldestUnknown') : words.t('oldest', { age: words.age(at - oldest) })}</p>}
      {unknown.length > 0 && <p className="x-oldest" data-open>{words.t('unknown', { count: unknown.length })}</p>}
      {open + unknown.length === 0 && !short && <p className="x-oldest">{words.t('allDone')}</p>}
      <table>
        <tbody>
          {rows.map(({ entry, is }) => {
            const { key, title } = state(entry.id);
            return (
              <tr key={entry.id} data-key={key} data-open={is !== 'over' || undefined}>
                <td>{entry.at !== undefined && <time dateTime={new Date(entry.at).toISOString()}>{sameDay(entry.at, at, zone) ? words.time(entry.at, zone) : words.day(entry.at, zone)}</time>}</td>
                <th scope="row"><bdi>{nameIn(entry, phone.fields) ?? words.t('noName')}</bdi></th>
                <td>{title}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="x-line">{words.t('onlyHere', { zone: words.zone(zone) })}{short && ` ${words.t('short')}`}</p>
    </>
  );
  return (
    <div className="x-today">
      <p className="x-line">{words.day(at, zone)}</p>
      {list}
      <button type="button" className="ph-second" onClick={() => window.print()}>{words.t('print')}</button>
      {createPortal(
        <section className="x-print" aria-hidden="true" lang={words.lang}>
          <h1>{words.t('today')}</h1>
          <p>{words.day(at, zone)}, {words.time(at, zone)}{practising(now) && `. ${said.t('practiceCopy')}`}</p>
          {list}
        </section>, document.body)}
    </div>
  );
}
