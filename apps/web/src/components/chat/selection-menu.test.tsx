import {
  emulateTouch,
  FakeEventSource,
  renderWithRouter,
  requestUrl,
  stubChat,
  stubRequestId,
} from '@/test/helpers';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import '@/index.css';

import { Conversation } from './conversation';
import { SelectionMenu } from './selection-menu';

test('text selected in a reply can be quoted in the next message', async () => {
  const fetch = stubChat();

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': {} },
    entries: [
      {
        conversationId: 1,
        id: 1,
        kind: 'pi.assistant',
        model: [
          {
            content: [{ text: 'foo bar', type: 'text' }],
            role: 'assistant',
            timestamp: 0,
          },
        ],
      },
    ],
  });

  await screen.getByText('foo bar').tripleClick();
  await screen.getByRole('button', { exact: true, name: 'Quote' }).click();

  const composer = screen.getByRole('textbox');

  await expect.element(composer).toHaveFocus();
  await expect
    .element(screen.getByRole('list', { name: 'Quotes' }))
    .toHaveTextContent('foo bar');

  const requestId = stubRequestId();

  await userEvent.keyboard('baz{Enter}');

  const sent = () =>
    fetch.mock.calls.flatMap(([input, init]) =>
      requestUrl(input).pathname === '/api/conversations/1/messages'
        ? [init?.body]
        : []
    );

  await expect.poll(sent).toEqual([
    JSON.stringify({
      attachments: [],
      content: '> foo bar\n\nbaz',
      requestId,
      steer: true,
    }),
  ]);
  await expect
    .element(screen.getByRole('list', { name: 'Quotes' }))
    .not.toBeInTheDocument();
});

test('on a touch screen the menu shows at the other end of the chat, clear of the phone’s own', async () => {
  await emulateTouch();

  const screen = await render(
    <>
      <div
        className='fixed inset-x-0 top-20 flex h-100 flex-col justify-between'
        data-chat='main'
      >
        <p data-quotable>foo</p>
        <p data-quotable>bar</p>
      </div>
      <SelectionMenu onQuote={() => undefined} />
    </>
  );

  const select = (text: string) =>
    window.getSelection()?.selectAllChildren(screen.getByText(text).element());

  const gaps = () => {
    const menu = document.querySelector('[role=toolbar]');

    const chat = screen.container.querySelector('[data-chat]');

    if (!chat || !menu) {
      return undefined;
    }

    const outer = chat.getBoundingClientRect();
    const inner = menu.getBoundingClientRect();

    return {
      above: Math.round(inner.top - outer.top),
      below: Math.round(outer.bottom - inner.bottom),
    };
  };

  select('foo');

  await expect.poll(gaps).toMatchObject({ below: 6 });

  select('bar');

  await expect.poll(gaps).toMatchObject({ above: 6 });
});
