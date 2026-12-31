import { useRef, useState } from 'react';
import { practising } from '../app/now';
import { useWords } from '../words/use';
import { coveredText, lastBoxOf, lastForm } from './covered';
import type { PartProps } from './Sheet';

/** The text for somebody who can help. The person reads it before it goes anywhere. */
export function Helper({ phone, words }: PartProps) {
  const { t } = useWords();
  const text = useRef<HTMLTextAreaElement>(null);
  const [said, setSaid] = useState<'copied' | 'byHand'>();
  const { now, entry, status, job, form, fields } = phone;
  const tape = now.tapeOf?.(entry!.id);
  const shot = lastForm(tape, form.fields);
  const { box, hiddenAfter } = lastBoxOf(tape, fields);
  const end = tape?.shots.at(-1);
  const typed = box && t('typingBox', { label: box.label });
  const step = end?.state === 'checking' ? t('checking') : typed && (hiddenAfter ? words.t('thenHidden', { step: typed }) : typed);
  const message = [
    [form.name, practising(now) && t('practiceCopy'), entry!.at && `${words.day(entry!.at)}, ${words.time(entry!.at)}`].filter(Boolean).join('. '),
    `${words.t('state')}: ${[status?.title, job?.reason].filter(Boolean).join(', ')}`,
    step && `${words.t('lastStep')}: ${step}`,
    '',
    shot ? `${words.t('screen')}:\n${coveredText(shot.screen, form.fields.filter((f) => !fields.includes(f)))}` : words.t('noScreen'),
  ].filter((line) => line !== undefined).join('\n').replace(/[\u2066-\u2069]/g, '');

  const copy = async () => {
    try { await navigator.clipboard.writeText(message); setSaid('copied'); } catch { text.current?.focus(); text.current?.select(); setSaid('byHand'); }
  };
  const share = async () => {
    try { await navigator.share({ text: message }); } catch (error) {
      // The person closed the share sheet. That is no failure.
      if (!(error instanceof Error && error.name === 'AbortError')) await copy();
    }
  };
  const canShare = typeof navigator.share === 'function';
  return (
    <div className="x-helper">
      <p className="x-line" id="x-helper-line">{words.t('helperSees')}</p>
      <textarea ref={text} readOnly dir="auto" rows={Math.min(24, message.split('\n').length + 1)} value={message} aria-labelledby="x-helper-line" spellCheck={false} />
      <p className="x-said" role="status">{said && words.t(said)}</p>
      <div className="x-pair">
        <button type="button" className={canShare ? 'ph-second' : 'ph-main'} onClick={() => void copy()}>{words.t('copy')}</button>
        {canShare && <button type="button" className="ph-main" onClick={() => void share()}>{words.t('share')}</button>}
      </div>
    </div>
  );
}
