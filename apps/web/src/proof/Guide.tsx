import type { JobState } from '@1994/contract';
import prices from '../../../../docs/proof/prices.json' with { type: 'json' };
import { en } from '../words/en.ts';
import { Fold } from './Fold.tsx';

const failures = [
  ['refused', 'The program rejects a field', 'Change the entry and try again.'],
  ['set_aside', 'An entry fails twice, or there is no room to keep it', 'We stop trying. The next entry goes on.'],
  ['conflict', 'The record changed during your edit', 'Choose whose version to keep.'],
  ['unsure', 'The save is in doubt', 'Check the old screen before trying again.'],
  ['dropped', 'The shop copy ends before your turn', 'Nothing was typed.'],
] satisfies [JobState, string, string][];

function Price({ id }: { id: keyof typeof prices }) {
  const { price, source, read } = prices[id];
  return <span data-price={id}>{id === 'emulator' ? 'One emulator' : 'One consultant'}: <a href={source}>{price}</a> (read {read})</span>;
}

export function Guide({ home }: { home: string }) {
  return (
    <>
      <Fold title="What breaks">
        <p>Phone messages in the <a href={home + 'apps/web/src/phone/says.ts'}>save rules</a></p>
        <table role="table" aria-label="Phone messages in the save rules">
          <thead role="rowgroup"><tr role="row">
            <th scope="col" role="columnheader">What breaks</th>
            <th scope="col" role="columnheader">What you see</th>
            <th scope="col" role="columnheader">Your entry</th>
          </tr></thead>
          <tbody role="rowgroup">{failures.map(([state, cause, result]) => (
            <tr key={state} data-state={state} role="row">
              <th scope="row" role="rowheader">{cause}</th>
              <td role="cell" data-head="What you see">{en[state]}</td>
              <td role="cell" data-head="Your entry">{result}</td>
            </tr>
          ))}</tbody>
        </table>
      </Fold>
      <Fold title="Will not work if">
        <ul>
          <li>The screen uses pictures instead of text.</li>
          <li>The program needs a hardware key.</li>
          <li>Several computers write to the same files.</li>
          <li>You only rent the program.</li>
          <li>You need letters we have not checked.</li>
        </ul>
        <p><a href="/setup/">Check your own program</a></p>
      </Fold>
      <Fold title="Other ways to do this">
        <dl>
          <dt>Run it on a new PC</dt>
          <dd>For shops that do not need a phone. <Price id="emulator" />. <Price id="consultant" />.</dd>
          <dt>Show the old screen on a phone</dt>
          <dd>For staff who know the menus and need every command.</dd>
          <dt>Redraw the screen with touch buttons</dt>
          <dd>For teams that want the same steps with larger controls.</dd>
          <dt>Build new screens to read the files</dt>
          <dd>For people who only look up records.</dd>
          <dt>Rebuild the program</dt>
          <dd>For shops that need many people to write at once.</dd>
          <dt>Use our <a href="/">short form</a></dt>
          <dd>For staff who repeat the same entry and can take turns.</dd>
        </dl>
        <p className="not"><a href={home + 'docs/plan/TASKS.md?plain=1#L240'}>Ways considered</a> · <a href={home + 'docs/proof/prices.json'}>Price sources</a></p>
      </Fold>
      <Fold title="Four questions">
        <dl>
          <dt>Is it only an emulator?</dt>
          <dd>Keeping a stable program can be enough. We add a phone form.</dd>
          <dt>Is reading safer than typing?</dt>
          <dd>Yes, but reading cannot add a job. We type into a copy and keep it only after a <a href="#refuse">separate check</a>.</dd>
          <dt>Is it remote desktop?</dt>
          <dd>With remote desktop, your thumbs work the old screen. Here you fill in a form.</dd>
          <dt>Why not rewrite it?</dt>
          <dd>Rewrite it if the shop has outgrown the old rules.</dd>
        </dl>
      </Fold>
    </>
  );
}
