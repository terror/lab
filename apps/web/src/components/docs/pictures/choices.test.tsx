import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { Choices } from './choices';

test('what a choice says ends with a full stop', async () => {
  const screen = await render(
    <Choices
      className=''
      label='foo'
      onValueChange={() => undefined}
      options={[{ label: 'bar', says: 'Baz', value: 'bar' }]}
      value='bar'
    />
  );

  expect(screen.getByRole('paragraph').element().textContent).toBe('Baz.');
});
