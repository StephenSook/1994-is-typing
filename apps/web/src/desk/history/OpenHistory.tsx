import { useSay } from './useSay';

/** The way into the history. Its words come with it, so the first page does not carry them. */
export default function OpenHistory({ onOpen }: { onOpen: () => void }) {
  const say = useSay();
  return <button type="button" onClick={onOpen}>{say('open')}</button>;
}
