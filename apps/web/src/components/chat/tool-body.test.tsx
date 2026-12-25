import { ToolBody } from '@/components/tools';
import { renderWithQuery, renderWithRouter } from '@/test/helpers';
import { expect, test } from 'vitest';

test('a failed tool explains its error and keeps the raw output', async () => {
  const { screen } = await renderWithQuery(
    <ToolBody
      active={false}
      args={{}}
      callId='baz'
      details={{
        error: {
          issues: [{ keyword: 'required', message: 'foo', path: ['bar'] }],
          kind: 'invalid',
          message: 'qux',
        },
      }}
      history={[]}
      name='qux'
      output='quux'
    />
  );

  const shown = [
    screen.getByRole('paragraph').element().textContent,
    screen
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ];

  await screen.getByRole('button', { name: 'Show raw output' }).click();

  expect([
    ...shown,
    screen.container.querySelector('pre')?.textContent,
  ]).toEqual([
    'The model sent an invalid request, so the tool didn’t run.',
    ['bar is missing'],
    'quux',
  ]);
});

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

function PinBody({ pinned }: { pinned: boolean }) {
  return (
    <ToolBody
      active={false}
      args={{ pinned }}
      callId='baz'
      details={{ chat: { id: 1, pinned, title: 'foo' } }}
      history={[]}
      name='chat_pin'
      output=''
    />
  );
}

test('a chat preview says whether it was pinned or unpinned', async () => {
  const { screen } = await renderWithRouter(() => (
    <>
      <PinBody pinned />
      <PinBody pinned={false} />
    </>
  ));

  await expect
    .poll(() =>
      screen
        .getByRole('listitem')
        .elements()
        .map((item) => item.textContent)
    )
    .toEqual(['fooPinned', 'fooUnpinned']);
});
