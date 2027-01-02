// The /proof page. It is turned into plain HTML at build time and needs no script.
// No number is typed here: each one comes from docs/proof/numbers.json or from the recorded save.
import { Fragment, type ReactNode } from 'react';
import { Example } from './CostForm.tsx';
import { Fold } from './Fold.tsx';
import { Guide } from './Guide.tsx';
import { storageTable } from './limits.ts';
import type { Done, Numbers, Says } from './numbers.ts';
import { Record } from './Record.tsx';
import type { Save } from './save.ts';
import { HIGH, WIDE } from './size.ts';

const REPOSITORY = 'https://github.com/StephenSook/1994-is-typing';
const HOME = `${REPOSITORY}/blob/main/`;
/** GitHub shows line numbers of a Markdown file only in its plain view. */
const at = ({ file, line }: { file: string; line?: number }) => `${HOME}${file}${line ? `${file.endsWith('.md') ? '?plain=1' : ''}#L${line}` : ''}`;
/** A long path may break after a slash. */
const Path = ({ of }: { of: string }) => of.split('/').map((part, n) => <Fragment key={n}>{n > 0 && <>/<wbr /></>}{part}</Fragment>);

/** One file with every line of it that is used. */
function Sources({ of }: { of: Says[] }) {
  return [...new Set(of.map((s) => s.file))].map((file) => {
    const lines = of.filter((s) => s.file === file).sort((a, b) => a.line - b.line);
    return (<span key={file}>
      <Path of={file} />, {lines.length > 1 ? 'lines' : 'line'}{'\u00a0'}
      {lines.map((s, n) => <span key={s.line}>{n > 0 && ', '}<a href={at(s)} aria-label={`${file}, line ${s.line}`}>{s.line}</a></span>)}
    </span>);
  });
}

/** The whole screen for wide windows, and the part with the form for a phone. The same picture file. */
const VIEWS = [
  { name: 'whole', col: 0, row: 0, cols: 80, rows: 25 },
  { name: 'near', col: 9, row: 6, cols: 46, rows: 15 },
] as const;

function OldScreen({ save, label }: { save: Save; label: string }) {
  const { row, col, length } = save.box;
  return VIEWS.map((v) => (
    <svg key={v.name} className={v.name} role="img" aria-label={label} viewBox={`${v.col * 16} ${v.row * 32} ${v.cols * 16} ${v.rows * 32}`}>
      <image href="/src/proof/old-screen.png" width={WIDE} height={HIGH} />
      <rect className="mark" x={col * 16 - 7} y={row * 32 - 1} width={length * 16 + 14} height={34} rx="4" />
    </svg>
  ));
}

function Drawing({ save, numbers }: { save: Save; numbers: Numbers }) {
  const { marked, receipt } = save;
  const { licence } = numbers.picture;
  const program = numbers.programs[0]!;
  const hex = save.bytes.map((b) => b.toString(16).padStart(2, '0'));
  return (
    <figure>
      <div className="three">
        <div className="asked">
          <h2>The form asks</h2>
          <dl>{save.fields.map((f) => <div key={f.key}><dt>{f.label}</dt><dd>{f.key === marked.key ? <mark>{f.asked}</mark> : f.asked}</dd></div>)}</dl>
        </div>
        <div className="shown">
          <h2>The old program shows it, opened again</h2>
          <OldScreen save={save} label={`The customer form of the old program. Beside Nome stands ${marked.shown}, with the other boxes filled in below it.`} />
        </div>
        <div className="held">
          <h2>Its own file holds it</h2>
          <p className="sr">{`The bytes spell ${marked.found}.`}</p>
          <ol aria-hidden="true">{hex.map((h, n) => <li key={n}><span>{String.fromCharCode(save.bytes[n]!)}</span><code>{h}</code></li>)}</ol>
          <p className="where">{save.file}, from byte {save.at}. {receipt.rowsBefore} records before, {receipt.rowsAfter} after.</p>
        </div>
      </div>
      <figcaption>One recorded save of an invented customer in <a href={program.home}>{program.name}</a>, a car dealer's program from {program.year} by {program.maker} (<a href={licence.url}>{licence.name}</a>). The screen and the bytes come from that run. The form is drawn here.</figcaption>
    </figure>
  );
}

function Programs({ list }: { list: Numbers['programs'] }) {
  return (
    <table role="table">
      <caption>The 4 old programs</caption>
      <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Program</th><th scope="col" role="columnheader">Year</th><th scope="col" role="columnheader">Boxes in the form</th><th scope="col" role="columnheader">Corrected by hand</th></tr></thead>
      <tbody role="rowgroup">
        {list.map((p) => (
          <tr key={p.id} role="row">
            <th scope="row" role="rowheader"><a href={at({ file: `programs/${p.id}/SOURCE.md` })}>{p.name}</a><span>{p.shop}, {p.country}. By <a href={p.home}>{p.maker}</a>.</span></th>
            <td role="cell" data-head="Year">{p.year}</td><td role="cell" data-head="Boxes in the form">{p.boxes}</td><td role="cell" data-head="Corrected by hand">{p.corrections}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Result({ entry: e, children }: { entry: Done; children?: ReactNode }) {
  return (
    <article id={e.id}>
      <div className="says">
        <h3>{e.asked}</h3>
        <p className="result">{e.result}</p>
        <p className="not"><strong>What this does not show.</strong> {e.not}</p>
        {children}
      </div>
      <details className="how"><summary>How to check this</summary><dl className="from">
        <div><dt>Tried</dt><dd>{e.tries}</dd></div>
        <div><dt>Where</dt><dd>{e.ran}</dd></div>
        <div><dt>{'commit' in e.when ? 'Written up' : 'Measured'}</dt><dd>{e.when.date}</dd></div>
        <div><dt>Source</dt><dd><Sources of={[...e.sources, ...(e.more ?? [])]} />{e.data && <span><a href={at({ file: e.data })}><Path of={e.data} /></a></span>}</dd></div>
        <div className="again"><dt>Run it again</dt><dd><code>{e.command}</code><span>Needs: {e.needs}.</span></dd></div>
      </dl></details>
    </article>
  );
}

export function Page({ numbers, save }: { numbers: Numbers; save: Save }) {
  return (
    <>
      <a className="skip" href="#results">Skip to the results</a>
      <header>
        <p><a href="/">1994 Is Typing</a></p>
        <h1>Does it really work, and how do you know?</h1>
        <p className="lead">In the tests on this page, yes. Follow one name from the form, through the old program, into the program's own file. Only when it is found there may the phone say Saved. <a href="#h-limits">What does not work yet</a> is here too. <a href="/learn/">Watch it learn a program</a>.</p>
      </header>
      <main>
        <Drawing save={save} numbers={numbers} />
        <div id="results">
          {numbers.groups.map((g) => (
            <section key={g.id} aria-labelledby={`h-${g.id}`}>
              <h2 id={`h-${g.id}`}>{g.heading}</h2>
              {g.entries.map((e) => e.result === null ? (
                <article key={e.id} id={e.id} className="waiting">
                  <div className="says"><h3>{e.asked}</h3><p className="result">Not run yet.</p></div>
                  <dl className="from"><div><dt>Waits for</dt><dd><a href={at({ file: 'PLAN.md' })}>{e.waits}</a></dd></div></dl>
                </article>
              ) : <Result key={e.id} entry={e}>{e.id === 'programs' && <Programs list={numbers.programs} />}</Result>)}
            </section>
          ))}
        </div>
        <section aria-labelledby="h-limits" className="limits">
          <h2 id="h-limits">What does not work yet</h2>
          <ul>{numbers.limits.map((l) => <li key={l.text}>{l.text} <span><Sources of={[l.source]} /></span></li>)}</ul>
        </section>
        <Record numbers={numbers} at={at} repo={REPOSITORY} />
        <Guide home={HOME} />
        <Example home={HOME} example={numbers.example} />
        <Fold title="Compare two files">
          <p>Files never leave your browser. Choose two DBF copies with the same layout, up to <a href={at({ file: 'apps/web/src/proof/limits.ts' })}>{numbers.fileMiB} MiB and {numbers.fileCells.toLocaleString('en-US')} cells</a> each.</p>
          <p className="not">The <a href={at({ file: 'crates/book/src/compare.rs' })}>checker</a> compares rows by position and uses the first field as the key. {storageTable.toUpperCase()} letters. No separate memo files.</p>
          <noscript>Turn on scripts to compare files.</noscript>
          <iframe title="Compare DBF files" loading="lazy" src="/proof/compare.html" />
        </Fold>
      </main>
      <footer>
        <p>The results here come from <a href={at({ file: 'docs/proof/numbers.json' })}>one file</a>. <a href={at({ file: 'apps/web/test/proof/proof.test.ts' })}>A test</a> opens each source again and fails when a figure or a quote is not in its source. Prices and the recorded save have files of their own.</p>
        <p><a href="/notices.txt">Licences of the work of others</a></p>
      </footer>
    </>
  );
}
