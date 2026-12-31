import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { PixelText } from '../../src/desk/PixelText';

it('words from right to left are never drawn letter by letter from the left', () => {
  for (const words of ['1994 \u05de\u05e7\u05dc\u05d9\u05d3\u05d4', '\u0628\u0631\u0646\u0627\u0645\u062c', '\u092a\u0941\u0930\u093e\u0928\u093e']) {
    const { container, unmount } = render(<PixelText text={words} />);
    expect(container.querySelector('canvas'), words).toBeNull();
    expect(container.textContent).toBe(words);
    unmount();
  }
  expect(render(<PixelText text={'1994 est\u00e1 \u0434\u0440\u0443\u043a\u0443\u0454'} />).container.querySelector('canvas')).not.toBeNull();
});
