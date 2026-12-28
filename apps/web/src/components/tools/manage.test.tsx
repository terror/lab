import { ToolBody } from '@/components/tools';
import { renderWithRouter } from '@/test/helpers';
import { expect, test } from 'vitest';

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
