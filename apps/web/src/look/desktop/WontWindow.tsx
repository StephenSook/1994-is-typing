import { useWords } from '../../words/use';

const LIST = ['limitPictures', 'limitKey', 'limitShared', 'limitRented', 'limitLetters'] as const;

export function WontWindow() {
  const { t } = useWords();
  return (
    <>
      <ul className="wont">{LIST.map((key) => <li key={key}>{t(key)}</li>)}</ul>
      <a href="/setup/" target="_blank" rel="noopener" style={{ display: 'inline-block', padding: '12px 16px', color: 'inherit' }}>{t('fitAsk')}</a>
    </>
  );
}
