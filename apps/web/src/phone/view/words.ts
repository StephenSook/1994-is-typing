// Every word on the phone, in one place. Another lane brings the other languages in the same shape.
import { nameOf, type OldProgram, type Problem, type Status, type StatusKey } from './types';

export interface Said { title: string; line?: string }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function savedLine(line: Status['line']): string | undefined {
  switch (line?.key) {
    case 'add': return line.added === undefined || line.unchanged === undefined ? undefined
      : `Found in the shop's file. ${plural(line.added, 'new row', 'new rows')}. ${plural(line.unchanged, 'old row', 'old rows')} the same.`;
    case 'edit': return 'Record updated.';
    case 'desk': return 'Desk changes saved.';
    case 'undo': return 'Entry undone.';
    case 'restore': return 'Copy restored.';
    default: return undefined;
  }
}

export function say(status: Status, program: OldProgram): Said {
  const old = nameOf(program);
  const ahead = (status.position ?? 1) - 1;
  const words: Record<StatusKey, Said> = {
    idle: { title: 'Ready' },
    waiting: { title: 'Waiting', line: ahead === 0 ? 'You are next.' : `${ahead} ahead of you.` },
    typing: { title: `${old} is typing`, line: 'You can put the phone down.' },
    checking: { title: 'Checking the file' },
    saved: { title: 'Saved', line: savedLine(status.line) },
    refused: { title: 'The old program said no' },
    conflict: { title: 'Someone changed this', line: 'It is not what you opened.' },
    unsure: { title: 'Could not tell', line: 'Please look at the screen. Is it there?' },
    set_aside: { title: 'Set aside', line: 'It failed twice. The next entry goes on.' },
    undone: { title: 'This entry was undone' },
    dropped: { title: 'Not typed in', line: 'This copy of the shop has ended.' },
    waiting_on_phone: { title: `${status.waiting} waiting on this phone`, line: status.waiting === 1 ? 'It goes out by itself when the signal is back.' : 'They go out by themselves when the signal is back.' },
    offline: { title: 'Your phone is offline', line: 'You can still fill in the form.' },
    machine_starting: { title: 'Waiting for the old computer', line: 'It is starting. Your entry is safe.' },
    machine_wait: { title: 'Waiting for the old computer', line: 'It is busy. Your entry is safe.' },
    database_asleep: { title: 'Waking up', line: 'This takes a moment.' },
    power_cut: { title: 'Power is off', line: 'Checking your entry.' },
    line_paused: { title: 'The line is paused', line: 'Your entry waits.' },
    keyboard_taken: { title: 'Someone is at the old keyboard', line: 'Your entry waits.' },
    practice: { title: 'Practice copy', line: 'It runs in your browser. Nothing leaves it.' },
    saved_in_browser: { title: 'Saved in this browser', line: 'Practice copy. No shop has it.' },
    refreshing: { title: 'Looking again' },
    read_back: { title: 'Read back on the screen', line: 'The old computer shows it.' },
  };
  return words[status.key];
}

export function problemWords(problem: Problem, label: string, old: string): string {
  switch (problem.code) {
    case 'required': return `Fill in ${label.toLowerCase()} first.`;
    case 'letter': return `${old} has no letter ${problem.letter}`;
    case 'length': return `Too long by ${problem.bytes - problem.limit}. ${old} has room for ${problem.limit}.`;
    case 'date': case 'century': return 'Write the date with the full year.';
    case 'number': case 'places': return 'Write a plain number.';
    case 'minus': return 'This box takes no minus.';
    case 'choice': return `Pick one that ${old} knows.`;
    case 'mask': return `This does not fit the old box.`;
    case 'unsupported': return `${old} cannot take this yet.`;
  }
}
