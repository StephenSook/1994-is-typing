import { useWords } from '../../words/use';
import { useVersusWords } from './words';

/** The way to /by-hand, in a tab of its own, so the old computer here stays as it is. */
export function HandLink() {
  const { t } = useVersusWords(useWords().lang);
  return <a href="/by-hand/" target="_blank" rel="noopener"><span>{t('title')}</span></a>;
}
