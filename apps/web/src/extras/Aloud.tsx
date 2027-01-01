import { useCallback, useEffect, useRef, useState } from 'react';
import { sayLines, spoken, type Line } from './speech';
import type { ExtraWords } from './words';

/** The record as the file held it when the entry was saved, read box by box. It begins with the tap that opened it. */
export function Aloud({ lines, voice, words }: { lines: readonly Line[]; voice: SpeechSynthesisVoice; words: ExtraWords }) {
  const [now, setNow] = useState<string>();
  const [runs, setRuns] = useState(true);
  const quiet = useRef<() => void>(undefined);
  const read = useCallback(() => sayLines(voice, lines.map(({ key, label, value }) => ({ key, words: `${label}: ${spoken(value)}.` })), { line: setNow, end: () => { setRuns(false); setNow(undefined); } }), [lines, voice]);
  const first = useRef(read);
  useEffect(() => { quiet.current = first.current(); return () => quiet.current?.(); }, []);
  const stop = () => { quiet.current?.(); setRuns(false); setNow(undefined); };
  return (
    <div className="x-aloud">
      <p className="x-line">{words.t('aloudFrom')}</p>
      <dl>{lines.map(({ key, label, value }) => <div key={key} data-now={now === key || undefined}><dt>{label}</dt><dd><bdi>{value}</bdi></dd></div>)}</dl>
      <button type="button" className="ph-second" onClick={() => { if (runs) return stop(); setRuns(true); quiet.current = read(); }}>{words.t(runs ? 'stop' : 'readAgain')}</button>
    </div>
  );
}
