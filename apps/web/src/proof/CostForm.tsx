import { Fold } from './Fold.tsx';
import type { Numbers } from './numbers.ts';

export function CostForm({ minutes, cents, sleep, seconds }: Numbers['example']) {
  return (
    <div id="cost-form" data-seconds={seconds} data-sleep={sleep}>
      <label>Awake minutes per day<input id="minutes" type="number" min="0" max="1440" step="any" defaultValue={minutes} /></label>
      <label>US cents per awake hour<input id="rate" type="number" min="0" step="any" defaultValue={cents} /></label>
      <label>Sleeps per day<input id="sleeps" type="number" min="0" max="1440" step="1" defaultValue="1" /></label>
      <label>Saved records per day (your number)<input id="records" type="number" min="1" step="1" /></label>
      <output aria-live="polite" />
    </div>
  );
}

export function Example({ home, example }: { home: string; example: Numbers['example'] }) {
  return (
    <Fold title="Cost calculator">
      <div id="example">
        <p>Awake hours x hourly rate + sleeps x sleep price = daily machine cost per shop. Divide by saved records for cost per record.</p>
        <p className="result">At the <a href={home + 'docs/spikes/2b.md?plain=1#L26'}>test limit</a> of {example.minutes} minutes, <a href={home + 'docs/spikes/2b.md?plain=1#L59'}>{example.cents} cents per hour</a> and one sleep of {example.sleep} cents give about {example.total} cents.</p>
        <p className="not">Estimate from AWS's price list for one machine at rest. At full load an hour costs up to {example.full} cents. Database and storage are not in it. We have no shop bill.</p>
        <p className="not">Machine timing in <a href="#practice">browser practice</a> only. About {example.seconds} seconds per record, or {example.duration} minutes x records per day. No person has been timed.</p>
        <iframe title="Change the cost estimate" loading="lazy" src="/proof/cost.html" />
      </div>
    </Fold>
  );
}
