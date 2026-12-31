import type { Form, ReceiptView } from '@1994/contract';
import { PixelPicture } from './PixelPicture';

const PARTS = [
  { icon: 'typist', words: 'This part types. It never sees the file.' },
  { icon: 'reader', words: 'This part reads the file. It cannot type.' },
  { icon: 'plug', words: 'This part cuts the power. Nothing else.' },
] as const;

/** The last saved entry, three times: as it was sent, as the old screen showed it, as the file holds it. */
export function ProofWindow({ receipt, form }: { receipt?: ReceiptView; form: Form }) {
  return (
    <div className="proof">
      {receipt && !receipt.hidden ? (
        <table>
          <thead><tr><th><span className="sr-only">Box</span></th><th>The phone sent</th><th>The old screen shows</th><th>The file holds</th></tr></thead>
          <tbody>
            {receipt.fields.map((f) => (
              <tr key={f.key}><th scope="row">{form.fields.find((x) => x.key === f.key)?.label ?? f.key}</th><td>{f.asked}</td><td>{f.shown}</td><td>{f.found}</td></tr>
            ))}
          </tbody>
        </table>
      ) : <p className="win-empty">{receipt ? 'This entry is not yours, so its words stay hidden.' : 'Save one entry. What the phone sent, what the old screen shows and what the file holds will stand here side by side.'}</p>}
      <ul className="parts">{PARTS.map((p) => <li key={p.icon}><PixelPicture name={p.icon} />{p.words}</li>)}</ul>
    </div>
  );
}
