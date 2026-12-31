import { createContext, useContext } from 'react';
import type { wordsFor } from '.';

export type Said = ReturnType<typeof wordsFor>;
export const WordsContext = createContext<Said | null>(null);

/** The words of the chosen language. */
export function useWords(): Said {
  const words = useContext(WordsContext);
  if (!words) throw Error('No words on this page');
  return words;
}
