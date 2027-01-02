import { use } from 'react';
import { useWords } from '../../words/use';
import { say, tableFor } from './words';

/** The words of this folder. The screen waits until they are there, so a language never changes in front of the reader. */
export function useSay() {
  const { lang, number } = useWords();
  return say(use(tableFor(lang)), number);
}
