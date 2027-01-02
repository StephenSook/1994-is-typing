import { useWords } from '../../words/use';

/** Hands out one file of the shop as it is now. Nothing stands here while nobody can give its bytes: today only the practice copy can. */
export function Download({ file, give }: { file?: string; give?: (file: string) => void }) {
  const { t } = useWords();
  if (!file || !give) return null;
  return <button type="button" onClick={() => give(file)}>{t('buttonDownload')} <bdi dir="ltr">{file}</bdi></button>;
}
