import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Tapes } from '../../src/desk/Tapes';
import { WontWindow } from '../../src/look/desktop/WontWindow';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';

afterEach(cleanup);
const nothing = () => {};

it.each([
  ['the labels in the room', <Tapes night={false} onNight={nothing} sound={false} onSound={nothing} onSit={nothing} />],
  ['the labels under the form on a phone', <Tapes night={false} onNight={nothing} sound={false} onSound={nothing} onSit={nothing} onLook={nothing} />],
  ['the window with our limits', <WontWindow />],
])('%s lead to the page for a shop, in a tab of its own', async (_, part) => {
  render(<WordsContext value={await loadWords('en')}>{part}</WordsContext>);
  const link = screen.getByRole('link', { name: 'Will it work for my shop?' });
  expect(link.getAttribute('href')).toBe('/setup/');
  expect(link.getAttribute('target')).toBe('_blank');
});
