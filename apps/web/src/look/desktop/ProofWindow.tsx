import { practising } from '../../app/now';
import type { DeskState } from '../../desk/types';
import { useSeen } from '../../desk/useSeen';
import { whyEmpty } from '../../desk/whatNow';
import { useWords } from '../../words/use';
import { copiesOf, lastProof, savedIds } from './copies';
import { PixelPicture } from './PixelPicture';

const PARTS = [{ icon: 'typist', words: 'partTypes' }, { icon: 'reader', words: 'partReads' }, { icon: 'plug', words: 'partPower' }] as const;

/** The last saved entry, three times: as it was sent, as the old screen showed it, as the file holds it. */
export function ProofWindow({ state: { now, form, act } }: { state: DeskState }) {
  const { t } = useWords();
  const receipt = lastProof(now, form);
  // The newest one that can be shown is enough. As long as there is none, it can be any of them.
  const ids = savedIds(now);
  useSeen(act, 'proof', receipt ? ids.slice(0, ids.indexOf(receipt.jobId) + 1) : ids);
  // What this phone sent is known here. Everything else in the receipt was filled in by the machine, whatever the receipt calls it.
  const own = receipt && now.mine.find((e) => e.id === receipt.jobId)?.send;
  const hidden = !receipt && copiesOf(now).some((r) => r.hidden.length > 0 || r.restricted || r.fields.length > 0);
  return (
    <div className="proof">
      {receipt ? (
        <div className="proof-boxes" tabIndex={0} role="group" aria-label={t('windowProof')}><table>
          <thead><tr><td /><th>{t('sent')}</th><th>{t('shown')}</th><th>{t('found')}</th></tr></thead>
          <tbody>
            {receipt.fields.map((f) => (
              <tr key={f.key}>
                <th scope="row">{form.fields.find((x) => x.key === f.key)!.label}</th>
                <td data-head={t('sent')}><bdi>{!own || Object.hasOwn(own, f.key) ? f.asked : ''}</bdi></td><td data-head={t('shown')}><bdi>{f.shown}</bdi></td><td data-head={t('found')}><bdi>{f.found}</bdi></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : <p className="win-empty">{whyEmpty({ now }, hidden ? 'proofHidden' : 'proofEmpty', t)}</p>}
      {receipt && !practising(now) && <p className="win-note">{t('ownCheck')}</p>}
      {/* The three parts are three machines in the cloud. The practice copy has none of them. */}
      {practising(now) ? <p className="win-note">{receipt && <>{t('ownCheck')} </>}{t('practiceReceipt')}</p> : <ul className="parts">{PARTS.map((p) => <li key={p.icon}><PixelPicture name={p.icon} />{t(p.words)}</li>)}</ul>}
    </div>
  );
}
