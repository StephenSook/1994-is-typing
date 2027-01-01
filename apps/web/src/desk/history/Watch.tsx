// Listens for as long as the old computer is on the page: when an entry was saved, and what a power cut did.
import { lazy, Suspense, useState } from 'react';
import { Guard } from '../../app/Guard';
import { follow, type Story } from '../power';
import type { DeskState } from '../types';
import type { Layout } from '../useSize';
import { Listener } from './heard';

const Aftermath = lazy(() => import('./Aftermath'));

export default function Watch({ state, layout }: { state: DeskState; layout: Layout }) {
  const [story, setStory] = useState<Story>();
  const [closed, setClosed] = useState(false);
  const next = follow(story, state.now, state.form);
  if (next !== story) {
    setStory(next);
    if (next?.at === 'asked' && story?.at !== 'asked') setClosed(false);
  }
  return (
    <>
      <Listener now={state.now} />
      {next && !next.over && !closed && state.now.cut !== 'failed' && <Guard instead={null}><Suspense><Aftermath story={next} state={state} layout={layout} onClose={() => setClosed(true)} /></Suspense></Guard>}
    </>
  );
}
