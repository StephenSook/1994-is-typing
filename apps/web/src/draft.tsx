// The workshop page: the real page, but its old computer is a recording. It says so, it is a separate build, and nothing in the product links to it.
import { createRoot } from 'react-dom/client';
import { Visit } from './app/Visit';
import { atRest, openNow, type Line } from './app/now';
import type { Connect } from './app/useLine';
import { machine, recordedEntry, screen, snapshot } from './draft-assets/recorded';
import { openSession } from './session';
import { loadWords } from './words';

const memory = new Map<string, string>();
const session = openSession(() => ({ getItem: (n) => memory.get(n) ?? null, setItem: (n, v) => void memory.set(n, v), removeItem: (n) => void memory.delete(n), key: (n) => [...memory.keys()][n] ?? null, get length() { return memory.size; } }));
const store = openNow(atRest(true, [], 0));

const no = () => Promise.reject(Error('A recording cannot do this'));
const connect: Connect = async () => {
  const say = machine(store);
  say(snapshot(), screen('main-menu'));
  const none = () => undefined;
  const line: Line = {
    async send(entry) {
      session.sent(entry.id);
      store.set({ waiting: 0, phone: { mode: 'cloud' } });
      for (const [wait, event] of recordedEntry(entry.id, entry.send)) {
        await new Promise((go) => { setTimeout(go, wait); });
        say(event);
      }
    },
    ask: no, cut: no, takeKeyboard: no, find: no, previewUndo: no, undo: no, restore: no, lookAgain: no, keepMine: no, read: no, giveKeyboard: none, press: none, look: none, again: none, close: none,
  };
  return line;
};

document.title = `Recording: ${document.title}`;
void loadWords().then((words) => createRoot(document.getElementById('root')!).render(<Visit begin={() => ({ session, store })} connect={connect} practise={no} words={words} />));
