import { renderWithQuery } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { ToolCards } from './tool-steps';

test('a card that can’t be drawn leaves the ones beside it alone', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);

  const props = { progress: undefined, result: undefined, working: false };

  const { screen } = await renderWithQuery(
    <>
      <ToolCards
        call={{
          get arguments(): never {
            throw new Error('foo');
          },
          id: 'foo',
          name: 'delegate',
          type: 'toolCall',
        }}
        {...props}
      />
      <ToolCards
        call={{
          arguments: { tasks: [{ title: 'bar' }] },
          id: 'bar',
          name: 'delegate',
          type: 'toolCall',
        }}
        {...props}
      />
    </>
  );

  await expect
    .element(screen.getByRole('alert'))
    .toHaveTextContent('Couldn’t show this.');
  await expect
    .element(screen.getByRole('listitem'))
    .toHaveTextContent('barStopped');
});
