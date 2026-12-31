import type { Form } from '@1994/contract';
import type { Now } from '../app/now';
import { boxText } from './oldText';
import type { BoxAt } from './types';

const bare = (text: string) => text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The box of this visitor's newest entry that was typed last, while the old screen still shows its letters. A narrow phone
 * keeps it in view: after the last letter the old program puts its cursor at the other side, where nothing of the entry is.
 */
export function lastBox({ page, mine }: Pick<Now, 'page' | 'mine'>, form: Form): BoxAt | undefined {
  const entry = mine[0];
  if (!page?.screen || !entry || page.keyboard?.holder === 'person') return undefined;
  const field = form.fields.findLast((f) => entry.values[f.key]);
  const sent = field && bare(entry.send[field.key] ?? '');
  return sent && bare(boxText(page.screen, field.box.at)) === sent ? field.box.at : undefined;
}
