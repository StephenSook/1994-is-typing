// What a test may ask of a screen reader, and the stand-in for the rehearsal.
import type { Page } from '@playwright/test';
import type { Heard } from './rules.ts';

export interface Reader {
  voice: 'VoiceOver' | 'stand-in';
  /** Everything that was spoken so far, with its time. */
  readonly heard: Heard[];
  /** Goes up as long as somebody listens. */
  beats: () => number;
  begin: () => Promise<void>;
  nextHeading: () => Promise<void>;
  nextControl: () => Promise<void>;
  act: () => Promise<void>;
  type: (text: string) => Promise<void>;
  enter: () => Promise<void>;
  /** Asks where the keyboard is. */
  where: () => Promise<void>;
  /** Brings the keyboard to the place that was spoken last. */
  keyboardHere: () => Promise<void>;
  stop: () => void;
}

/**
 * It speaks no word and proves nothing about speech. It only lets the script itself be tried on any computer: names, focus and
 * states come out of the page in about the order of VoiceOver.
 */
export async function standIn(page: Page): Promise<Reader> {
  const heard: Heard[] = [];
  const say = (words: string) => { if (words) heard.push({ at: Date.now(), words }); };
  await page.exposeFunction('standInSays', say);
  await page.addInitScript(() => {
    const speak = (words: string) => void (window as unknown as { standInSays: (words: string) => void }).standInSays(words);
    let cursor: Element | undefined;
    const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const spoken = (el: Element) => {
      if (/^H\d$/.test(el.tagName)) return `heading level ${el.tagName[1]} ${text(el)}`;
      const name = el.getAttribute('aria-label') ?? (text((el as HTMLInputElement).labels?.[0]) || text(el));
      if (el.matches('input[type=radio]')) return `${name} radio button, ${text(el.closest('.row')?.querySelector('label'))} radio group`;
      if (el.matches('input, select')) return `${name} ${el.matches('select') ? 'pop up button' : 'edit text'}${el.hasAttribute('aria-invalid') ? ' invalid data' : ''}`;
      return el.matches('button, summary') ? `${name} button` : text(el);
    };
    const go = (what: string) => {
      const next = [...document.querySelectorAll(what)].find((el) => el.checkVisibility() && (!cursor?.isConnected || cursor.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
      if (next) speak(spoken(cursor = next));
    };
    Object.assign(window, { standIn: { go, act: () => (cursor as HTMLElement).click(), focus: () => (cursor as HTMLElement).focus(), where: () => { speak(spoken(document.activeElement!)); } } });
    document.addEventListener('focusin', ({ target }) => {
      cursor = target as Element;
      speak(spoken(cursor));
      setTimeout(() => {
        const more = (target as Element).getAttribute('aria-describedby');
        if (more && target === document.activeElement) speak(text(document.getElementById(more)));
      }, 100);
    });
    const before = new Map<Element, string>();
    new MutationObserver(() => {
      for (const el of document.querySelectorAll('[role=status], [role=alert]')) {
        const now = el.checkVisibility() ? [...el.querySelectorAll('p, .old-words')].map(text).join('. ') || text(el) : '';
        if (before.get(el) !== now) { before.set(el, now); if (now) speak(now); }
      }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  const ask = (what: 'go' | 'act' | 'focus' | 'where', of?: string) => page.evaluate(([name, words]) => { (window as unknown as { standIn: Record<string, (words?: string) => void> }).standIn[name!]!(words); }, [what, of]);
  return {
    voice: 'stand-in',
    heard,
    beats: () => Date.now(),
    begin: async () => undefined,
    nextHeading: () => ask('go', 'h1, h2, h3'),
    nextControl: () => ask('go', 'button, input, select, summary'),
    act: () => ask('act'),
    type: (words) => page.keyboard.type(words),
    enter: () => page.keyboard.press('Enter'),
    where: () => ask('where'),
    keyboardHere: () => ask('focus'),
    stop: () => undefined,
  };
}
