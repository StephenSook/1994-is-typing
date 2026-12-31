// What we said too strongly, what each program did to us, and what a refusal leaves behind. All of it comes from docs/proof/numbers.json.
import { Fold } from './Fold.tsx';
import type { Numbers, Says } from './numbers.ts';

interface Props { numbers: Numbers; at: (place: { file: string; line?: number }) => string; repo: string }
type At = Props['at'];

/** One line leads to its source. The name of the file is long, so only its last part is shown. */
function From({ of: { file, line }, at }: { of: Says; at: At }) {
  return <a href={at({ file, line })} aria-label={`${file}, line ${line}`}>{file.split('/').at(-1)}, line {line}</a>;
}

export function Record({ numbers: { corrected, troubles, receipts, receiptRule }, at, repo }: Props) {
  return (
    <>
      <Fold title="What we corrected">
        <p>These sentences said too much, or were wrong. We changed them.</p>
        <ul className="rows" id="corrected">{corrected.map((c) => (
          <li key={c.about}>
            <h3>{c.about}</h3>
            <p><b>Before</b> <q>{c.before}</q></p>
            <p><b>Now</b> <q>{c.now}</q></p>
            <p className="src">{c.date}, <a href={`${repo}/commit/${c.commit}`}>change {c.commit}</a>, <a href={at({ file: c.file })}>{c.file.split('/').at(-1)}</a></p>
          </li>
        ))}</ul>
      </Fold>
      <Fold title="Trouble with each program">
        <div className="rows" id="troubles">{troubles.map((p) => (
          <section key={p.name} aria-label={p.name}>
            <h3>{p.name}</h3>
            <ul>{p.wrong.map((s) => <li key={s.text}>{s.text} <span className="src"><From of={s.source} at={at} /></span></li>)}</ul>
            <h4>Not tried yet</h4>
            <ul>{p.untried.map((s) => <li key={s.text}>{s.text} <span className="src"><From of={s.source} at={at} /></span></li>)}</ul>
          </section>
        ))}</div>
      </Fold>
      <Fold title="What a refusal leaves behind">
        <p>Only a change of the shop's file writes a receipt. The answers below are our recorded examples. <span className="src"><From of={receiptRule} at={at} /></span></p>
        <table role="table" id="receipts">
          <caption>Which answers leave a receipt</caption>
          <thead role="rowgroup"><tr role="row">
            <th scope="col" role="columnheader">What happened</th>
            <th scope="col" role="columnheader">Receipt</th>
            <th scope="col" role="columnheader">What is kept</th>
          </tr></thead>
          <tbody role="rowgroup">{receipts.map((r) => (
            <tr key={r.id} role="row">
              <th scope="row" role="rowheader">{r.what}<span className="src"><From of={r.source} at={at} /></span></th>
              <td role="cell" data-head="Receipt">{r.receipt}</td>
              <td role="cell" data-head="What is kept">{r.kept}</td>
            </tr>
          ))}</tbody>
        </table>
      </Fold>
    </>
  );
}
