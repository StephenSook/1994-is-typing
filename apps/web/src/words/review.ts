// Has a person read this translation, and is it still the one that was read? Loaded with a translation, never with the first English words.
import type { Hashes, Pack } from './catalog';
import { en, type Key, type Words } from './en';
// It measures the whole English list.
import './rest';

// A reviewer records these fingerprints at review time. Never generate a mark on load.
export function reviewHashes(words: Words): Hashes {
  const result = {} as Hashes;
  for (const key of Object.keys(en) as Key[]) {
    const text = JSON.stringify(words[key] ?? null);
    let value = 2166136261;
    for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
    result[key] = (value >>> 0).toString(16).padStart(8, '0');
  }
  return result;
}

export function isReviewed({ words, checked }: Pack): boolean {
  if (!checked?.date) return false;
  const source = reviewHashes(en);
  const local = reviewHashes(words);
  return (Object.keys(en) as Key[]).every((key) => checked.english[key] === source[key] && checked.local[key] === local[key]);
}
