import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { composing } from './composing';

test('the key that ends a composition belongs to it, also in Safari', async () => {
  const seen: boolean[] = [];

  const screen = await render(
    <input onKeyDown={(event) => seen.push(composing(event))} />
  );

  for (const init of [
    { isComposing: true },
    { isComposing: false, keyCode: 229 },
    { isComposing: false, keyCode: 13 },
  ]) {
    screen
      .getByRole('textbox')
      .element()
      .dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', ...init })
      );
  }

  expect(seen).toEqual([true, true, false]);
});
