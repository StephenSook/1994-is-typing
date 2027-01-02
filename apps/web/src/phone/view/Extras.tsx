import { useId, useState } from 'react';
import type { Found } from '../../app/afterEntry';
import { latinDigits } from '../../app/reader';
import type { PhoneModel } from '../../app/usePhone';
import { isOld } from '../page';
import { paste } from '../paste';
import { input, languages, type Language } from '../../words';
import { useWords } from '../../words/use';

interface Props { phone: PhoneModel; onLanguage: (lang: Language) => void }

/** Quiet tools behind "More": a message to fill the boxes from, an old record to change, and the language. */
export function Extras({ phone, onLanguage }: Props) {
  const { t, lang } = useWords();
  const [open, setOpen] = useState<'paste' | 'find'>();
  const tool = (name: 'paste' | 'find', label: string) => (
    <button type="button" className="tool" aria-expanded={open === name} onClick={() => setOpen(open === name ? undefined : name)}>{label}</button>
  );
  return (
    <div className="extras" ref={showTools}>
      {tool('paste', t('buttonPaste'))}
      {open === 'paste' && <Paste phone={phone} />}
      {!phone.practising && tool('find', t('find'))}
      {open === 'find' && <Find key={phone.now.gone} phone={phone} onDone={() => setOpen(undefined)} />}
      <label className="tool tool-language">
        <span>{t('language')}</span>
        <select value={lang} onChange={(e) => onLanguage(e.target.value as Language)}>
          {languages.map((l) => <option key={l} value={l} lang={l}>{ownName(l)}</option>)}
        </select>
      </label>
    </div>
  );
}

// Opening More should expose the tools and Save together when they fit.
// Only scroll the inner form, and keep the button that opened it in sight.
function showTools(tools: HTMLDivElement | null) {
  const form = tools?.closest('form');
  const more = form?.querySelector<HTMLElement>('.ph-more:focus:has(+ .extras)');
  if (form && more && form.scrollHeight - more.offsetTop <= form.clientHeight) {
    form.scrollTop = form.scrollHeight;
  }
}

const ownName = (lang: Language) => {
  const name = new Intl.DisplayNames([lang], { type: 'language', languageDisplay: 'standard' }).of(lang) ?? lang;
  return name.charAt(0).toLocaleUpperCase(lang) + name.slice(1);
};

function Paste({ phone }: { phone: PhoneModel }) {
  const { t, list } = useWords();
  const id = useId();
  const [text, setText] = useState('');
  const [left, setLeft] = useState<readonly string[]>();
  const fill = () => {
    const found = paste({ ...phone.form, fields: [...phone.fields] }, latinDigits(text), phone.reader);
    const filled = Object.entries(found.boxes).filter(([, box]) => box.value);
    phone.fill(Object.fromEntries(filled.map(([key, box]) => [key, box.value])), filled.filter(([, box]) => box.confidence !== 'sure').map(([key]) => key));
    setLeft(found.unused);
  };
  return (
    <div className="tool-in">
      <label htmlFor={id}>{t('pasteLabel')}</label>
      <textarea id={id} rows={3} autoFocus value={text} {...input} onChange={(e) => { setText(e.target.value); setLeft(undefined); }} />
      <button type="button" className="ph-second" disabled={!text.trim()} onClick={fill}>{t('buttonFill')}</button>
      <p role="status">{left && [t('reviewPaste'), left.length ? `${t('unused')}: ${list([...left])}` : ''].filter(Boolean).join(' ')}</p>
    </div>
  );
}

function Find({ phone, onDone }: { phone: PhoneModel; onDone: () => void }) {
  const { t } = useWords();
  const id = useId();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found>();
  const rows = found?.rows.filter((row) => !isOld(phone.now.page, row.key, found.at));
  const [busy, setBusy] = useState(false);
  const look = () => {
    if (!query.trim() || busy) return;
    setBusy(true);
    void phone.find(query.trim()).then((found) => { setBusy(false); setFound(found || undefined); });
  };
  // The box that names a record: the first one that must be filled in.
  const name = (phone.fields.find((f) => f.box.required) ?? phone.fields[0])?.key ?? '';
  return (
    <div className="tool-in">
      <label htmlFor={id}>{t('findLabel')}</label>
      <div className="find">
        <input id={id} type="search" autoFocus value={query} {...input} enterKeyHint="search" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); look(); } }} />
        <button type="button" className="ph-second" disabled={busy} onClick={look} aria-label={t('find')}><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M13.5 13.5 18 18M8.5 15a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z" /></svg></button>
      </div>
      <p role="status">{rows?.length === 0 && t(found!.rows.length ? 'findLarge' : 'findNone')}</p>
      {rows && rows.length > 0 && (
        <ul className="found">
          {rows.slice(0, 8).map((row) => (
            <li key={row.key}><button type="button" onClick={() => { phone.open(row, found!); onDone(); }}><bdi>{row.values[name] ?? row.key}</bdi><small><bdi>{row.key}</bdi></small></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
