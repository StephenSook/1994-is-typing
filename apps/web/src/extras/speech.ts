// Reads the saved record aloud with a voice of this device. The words are customer data, so a voice that sends them to a server is not used.
import type { Field, ReceiptView } from '@1994/contract';
import { useMemo, useSyncExternalStore } from 'react';

const base = (tag: string) => tag.toLowerCase().split(/[-_]/)[0];
const engine = () => (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined' ? undefined : speechSynthesis);

export function pickVoice(voices: readonly SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | undefined {
  const own = voices.filter((v) => v.localService && base(v.lang) === base(lang));
  return own.find((v) => v.lang.toLowerCase().replace('_', '-') === lang.toLowerCase()) ?? own.find((v) => v.default) ?? own[0];
}

/** Voices can come a moment after the page. */
const watch = (tell: () => void) => {
  const all = engine();
  all?.addEventListener?.('voiceschanged', tell);
  return () => all?.removeEventListener?.('voiceschanged', tell);
};
/** Undefined when this browser has no voice of its own for the language. Then there is no button. */
export function useVoice(lang: string): SpeechSynthesisVoice | undefined {
  const all = () => engine()?.getVoices() ?? [];
  // A browser may give new objects for the same voices at each call, so only the name tells whether something changed.
  const name = useSyncExternalStore(watch, () => pickVoice(all(), lang)?.voiceURI);
  return useMemo(() => all().find((v) => v.voiceURI === name), [name]);
}

export interface Line { key: string; label: string; value: string }

/** The boxes as the file holds them. What nobody filled in is not read out, but a box that was emptied is. */
export const linesOf = ({ kind, fields: boxes }: ReceiptView, fields: readonly Field[]): Line[] =>
  fields.flatMap(({ key, label }) => {
    const found = boxes.find((b) => b.key === key)?.found;
    return found === undefined || (!found && kind === 'add') ? [] : [{ key, label, value: found }];
  });

/** A long number is said digit by digit, because that is how a person checks it. */
export const spoken = (value: string) => value.replace(/\d{4,}/g, (digits) => [...digits].join(' '));

/** Says one line after the other. Gives the way to stop. */
export function sayLines(voice: SpeechSynthesisVoice, lines: readonly { key: string; words: string }[], on: { line: (key: string) => void; end: () => void }): () => void {
  const all = speechSynthesis;
  let over = false;
  const end = () => { if (!over) { over = true; on.end(); } };
  all.cancel();
  const said = lines.map(({ key, words }, i) => {
    const one = new SpeechSynthesisUtterance(words);
    one.voice = voice;
    one.lang = voice.lang;
    one.onstart = () => { if (!over) on.line(key); };
    // The rest would go on without a button that stops it.
    one.onerror = () => { if (!over) { end(); all.cancel(); } };
    if (i === lines.length - 1) one.onend = end;
    return one;
  });
  for (const one of said) all.speak(one);
  return () => { over = true; all.cancel(); said.length = 0; };
}
