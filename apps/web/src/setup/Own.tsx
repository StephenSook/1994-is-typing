// Words that come from the person's own files. They are drawn with a font of their computer. A font of ours can be split in parts that load one
// by one, and then a rare letter in a file name would send a request.
import { Fragment } from 'react';

/** Each part between the two signs of isolate() came from outside. */
export function Own({ text }: { text: string }) {
  return text.split(/(\u2068[^\u2069]*\u2069)/).map((part, i) => (i % 2 ? <span key={i} className="own">{part}</span> : <Fragment key={i}>{part}</Fragment>));
}
