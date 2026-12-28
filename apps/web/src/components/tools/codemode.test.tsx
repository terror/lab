import { ToolBody } from '@/components/tools';
import { renderWithQuery } from '@/test/helpers';
import { expect, test } from 'vitest';

test('a script says which of its calls failed or stopped', async () => {
  const { screen } = await renderWithQuery(
    <ToolBody
      active={false}
      args={{}}
      callId='baz'
      details={{
        calls: ['cancelled', 'error', 'ok', 'running'].map((status, id) => ({
          args: '{}',
          id,
          name: 'foo',
          status,
        })),
      }}
      history={[]}
      name='codemode'
      output='bar'
    />
  );

  expect(
    screen
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent)
  ).toEqual([
    'Running foo · Stopped',
    'Couldn’t run foo',
    'Ran foo',
    'Running foo',
  ]);
});
