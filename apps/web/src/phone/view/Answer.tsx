import type { ReceiptView } from '@1994/contract';
import { useId, useState, type ReactNode } from 'react';
import { PixelText } from '../../desk/PixelText';
import { fourChecks } from './checks';
import { Cross, NoSignal, Slips, Tick } from './marks';
import { nameOf, type OldAnswer, type OldProgram, type Status, type StatusKey } from './types';
import { say } from './words';

export interface AnswerActions {
  onAnother?: () => void;
  onChangeIt?: () => void;
  onTryAgain?: () => void;
  onKeepMine?: () => void;
  onKeepTheirs?: () => void;
  onThere?: () => void;
  onNotThere?: () => void;
}

type Tone = 'plain' | 'old' | 'good' | 'warn' | 'stop';
const TONES: Partial<Record<StatusKey, Tone>> = {
  typing: 'old', saved: 'good', saved_in_browser: 'good', read_back: 'good', refused: 'stop', conflict: 'warn', unsure: 'warn', set_aside: 'warn',
  power_cut: 'warn', waiting_on_phone: 'warn', offline: 'warn',
};

interface Props extends AnswerActions { status: Status; program: OldProgram; receipt?: ReceiptView; oldAnswer?: OldAnswer; sample?: boolean }

/** The foot of the phone after Save. One fact, one next step. */
export function Answer({ status, program, receipt, oldAnswer, sample, ...act }: Props) {
  const { title, line } = say(status, program);
  const { key } = status;
  const button = (label: string, onClick?: () => void, main = false): ReactNode => onClick && <button type="button" className={main ? 'ph-main' : 'ph-second'} onClick={onClick}>{label}</button>;

  if (key === 'typing') {
    return (
      <div className="answer" data-tone="old">
        <div className="bubble" role="status">
          <PixelText text={`${nameOf(program)} is typing`} colour="#ffffff" />
          <span className="bubble-dots" aria-hidden="true"><i /><i /><i /></span>
        </div>
        {sample ? button('Your turn', act.onAnother, true) : <p className="answer-line">{line}</p>}
      </div>
    );
  }
  return (
    <div className="answer" data-tone={TONES[key] ?? 'plain'} data-key={key}>
      <div className="answer-say" role="status">
        {key === 'waiting' && <Slips ahead={(status.position ?? 1) - 1} />}
        {(key === 'waiting_on_phone' || key === 'offline') && <NoSignal size={28} />}
        {key === 'refused' && <Cross size={26} />}
        {TONES[key] === 'good' && <Tick size={40} />}
        <div>
          <p className="answer-title">{title}</p>
          {line && <p className="answer-line">{line}</p>}
        </div>
      </div>
      {key === 'checking' && <i className="reading" aria-hidden="true" />}
      {key === 'refused' && oldAnswer && (
        <div className="old-words">
          <PixelText text={oldAnswer.words} colour="#ffffff" cell={oldAnswer.words.length > 24 ? 8 : 12} />
          {oldAnswer.meaning && <p>{oldAnswer.meaning}</p>}
        </div>
      )}
      {key === 'saved' && receipt && <Checks receipt={receipt} />}
      {key === 'saved' || key === 'saved_in_browser' || key === 'read_back' || key === 'undone' ? button(sample ? 'Your turn' : 'Add another', act.onAnother, true) : sample && button('Your turn', act.onAnother, true)}
      {key === 'refused' && button('Change it', act.onChangeIt, true)}
      {key === 'set_aside' && button('Try again', act.onTryAgain, true)}
      {key === 'conflict' && <div className="answer-pair">{button('Keep theirs', act.onKeepTheirs)}{button('Keep mine', act.onKeepMine, true)}</div>}
      {key === 'unsure' && <div className="answer-pair">{button('It is not there', act.onNotThere)}{button('It is there', act.onThere)}</div>}
    </div>
  );
}

function Checks({ receipt }: { receipt: ReceiptView }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const checks = fourChecks(receipt);
  return (
    <div className="checks">
      <button type="button" className="checks-open" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span>{open ? 'Hide the 4 checks' : 'See the 4 checks'}</span>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d={open ? 'M2.5 9 7 4.5 11.5 9' : 'M2.5 5 7 9.5 11.5 5'} /></svg>
      </button>
      <ol id={id} hidden={!open}>
        {checks.map((c) => <li key={c.key} data-ok={c.ok}>{c.ok ? <Tick size={20} /> : <Cross size={20} />}<span>{c.words}</span></li>)}
      </ol>
    </div>
  );
}
