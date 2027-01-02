import { OrBroke } from '../app/Broke';
import { told } from '../app/tabStore';
import type { Said } from '../words/use';
import { Page } from './Page';
import type { Words } from './words';

/** The page, and what stands there when it breaks. */
export function Guarded({ words, site, draftWord }: { words: Words; site: Pick<Said, 't'>; draftWord?: string }) {
  return <OrBroke look="broke" t={site.t} keep={told.keep}><Page words={words} draftWord={draftWord} /></OrBroke>;
}
