// What the extras have to see while it happens. It runs as long as one line does.
import type { Form } from '@1994/contract';
import type { NowStore } from '../app/now';
import type { Session } from '../session';
import { film } from './film';
import { watchList } from './gone';

export function watch(store: NowStore, session: Session, form: Form): () => void {
  const stops = [film(store, form), watchList(store, session)];
  return () => { for (const stop of stops) stop(); };
}
