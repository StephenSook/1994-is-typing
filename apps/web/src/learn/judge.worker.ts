// Compares files, away from the page, so that the page never stands still. The answers come from the Rust rules.
import type { Code } from './emulator';
import { loadRules, type Files, type Rules } from './rules';

export type JudgeAsk =
  | { t: 'plug'; rules: Code }
  | { t: 'keep'; folder: string; letters: string; files: Files }
  | { t: 'forget'; folder: string }
  | { t: 'ask'; id: number; op: string; question: object };
export type JudgeAnswer = { id: number; got?: unknown; broke?: string };

let rules: Promise<Rules>;
self.addEventListener('message', (e: MessageEvent<JudgeAsk | undefined>) => {
  const ask = e.data;
  if (ask?.t === 'plug') rules = loadRules(ask.rules);
  else if (ask?.t === 'keep') void rules.then((r) => { r.keep(ask.folder, ask.letters, ask.files); });
  else if (ask?.t === 'forget') void rules.then((r) => { r.forget(ask.folder); });
  else if (ask?.t === 'ask') {
    rules.then((r) => r.ask(ask.op as 'look', ask.question as never)).then(
      (got) => { self.postMessage({ id: ask.id, got } satisfies JudgeAnswer); },
      (error: unknown) => { self.postMessage({ id: ask.id, broke: String(error) } satisfies JudgeAnswer); },
    );
  }
});
