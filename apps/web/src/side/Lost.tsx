import type { Said } from '../words/use';
import { Card, HomeLink } from './Card.tsx';

/** Somebody came to an address that has no page. */
export const Lost = ({ words }: { words: Said }) => <Card words={words} title={words.t('lostPage')} action={<HomeLink>{words.t('buttonHome')}</HomeLink>} />;
