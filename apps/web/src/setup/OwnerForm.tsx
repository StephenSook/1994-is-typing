import type { Words } from './words';
import { COUNTRIES, DRIVES, type Need, type Owner } from './upload';

export function OwnerForm({ words, owner, step, needs, onChange }: { words: Words; owner: Owner; step: 'stopped' | Need[]; needs: Record<Need, string>; onChange: (next: Partial<Owner>) => void }) {
  const { t, list, country } = words;
  const places = COUNTRIES.map((code) => [code, country(code)] as const).sort((a, b) => a[1].localeCompare(b[1], words.lang));
  // The browser's list leaves out the plain "UTC", but a computer can be set to it.
  const zones = [...new Set(['UTC', owner.zone, ...Intl.supportedValuesOf('timeZone')])].filter(Boolean).sort();
  return (
    <section className="owner" aria-labelledby="owner" data-step={step === 'stopped' ? step : step.length ? 'missing' : 'told'}>
      <h2 id="owner">{t('owner')}</h2>
      {step !== 'stopped' && <div className="fields">
        <label className="field"><span>{t('maker')}</span><input className="own" dir="auto" value={owner.maker} maxLength={80} autoComplete="off" onChange={(e) => { onChange({ maker: e.target.value }); }} /></label>
        <label className="field"><span>{t('country')}</span><select value={owner.country} onChange={(e) => { onChange({ country: e.target.value }); }}>
          <option value="" disabled>{t('choose')}</option>
          {places.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select></label>
        <label className="field"><span>{t('zone')}</span><select value={owner.zone} onChange={(e) => { onChange({ zone: e.target.value }); }}>
          {zones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
        </select></label>
        <label className="field"><span>{t('drive')}</span><select value={owner.drive} onChange={(e) => { onChange({ drive: e.target.value }); }}>
          <option value="" disabled>{t('choose')}</option>
          {DRIVES.map((letter) => <option key={letter} value={letter}>{letter}:</option>)}
        </select></label>
      </div>}
      <p className="step" role="status">{step === 'stopped' ? t('stopped') : step.length ? t('missing', { list: list(step.map((need) => needs[need])) }) : t('told')}</p>
    </section>
  );
}
