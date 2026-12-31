import '@/index.css';
import { renderWithQuery } from '@/test/helpers';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';

import { ChatSplit } from './chat-split';
import { usePaneRoom } from './pane-room';

function Split() {
  const room = usePaneRoom();

  return (
    <ChatSplit app={undefined} pane={undefined} room={room}>
      <input aria-label={room.desktop ? 'foo' : 'bar'} />
    </ChatSplit>
  );
}

test('a chat stays as it is when the window becomes as narrow as a phone', async () => {
  await page.viewport(1280, 800);

  const { screen } = await renderWithQuery(<Split />);

  await screen.getByLabelText('foo').click();

  await page.viewport(414, 800);

  await expect.element(screen.getByLabelText('bar')).toHaveFocus();
});
