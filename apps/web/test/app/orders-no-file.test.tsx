// 19. The file with the later parts does not come, and somebody taps "Use an example".
import { screen as page } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import '../look/see';
import { render } from '@testing-library/react';
import { atRest, openNow } from '../../src/app/now';
import { Visit } from '../../src/app/Visit';
import { openSession } from '../../src/session';
import { loadWords } from '../../src/words';
import { storeOn } from '../map-store';

vi.mock('../../src/phone/view/later', () => { throw Error('The file did not come'); });

it('19. an example that cannot come is said, and the form stays as it was', async () => {
  const lost = vi.fn();
  process.on('unhandledRejection', lost);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const words = await loadWords('en');
  const session = openSession(() => storeOn(new Map()));
  render(<Visit begin={() => ({ session, store: openNow(atRest(true, [], 0)) })} connect={null} practise={() => Promise.reject(Error('no'))} words={words} />);
  await userEvent.click(await page.findByRole('button', { name: words.t('buttonExample') }));
  expect(await page.findByText(words.t('didNotWork'))).toBeTruthy();
  expect(page.getByRole('textbox', { name: 'Name' })).toHold('');
  await new Promise<void>((done) => { setImmediate(done); });
  expect(lost).not.toHaveBeenCalled();
  process.off('unhandledRejection', lost);
});
