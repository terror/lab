import { AssistantMessage } from '@/components/chat/assistant-message';
import { Choose } from '@/lib/chat/choose';
import {
  answering,
  called,
  emitChat,
  openChat,
  replied,
  returned,
  said,
} from '@/test/chat';
import { FakeEventSource, stubChat, stubFetch } from '@/test/helpers';
import { type ComponentProps, use } from 'react';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

vi.mock('@/components/chat/assistant-message', async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import('@/components/chat/assistant-message')
    >();

  return {
    ...original,
    AssistantMessage: vi.fn(
      (props: ComponentProps<typeof original.AssistantMessage>) => {
        use(Choose);

        return original.AssistantMessage(props);
      }
    ),
  };
});

function turn(id: number, callId: string) {
  const call = called(callId, 'bar');

  return [
    said(id, 'foo'),
    replied(id + 1, [call]),
    returned(id + 2, call, 'baz'),
    replied(id + 3, callId),
  ];
}

function rendered() {
  return vi
    .mocked(AssistantMessage)
    .mock.calls.flatMap(([{ results, row }]) =>
      row.parts.flatMap((part) =>
        part.type === 'toolCall'
          ? [[part.id, results.get(part.id)?.output]]
          : []
      )
    );
}

test('a new tool result renders only the reply it belongs to', async () => {
  stubChat({ running: true });

  const { client } = await openChat();

  const entries = [...turn(1, 'a'), ...turn(5, 'b')];

  const emit = (count: number) => emitChat(entries.slice(0, count), answering);

  emit(6);

  await expect.poll(rendered).toContainEqual(['a', 'baz']);

  await expect.poll(() => client.isFetching()).toBe(0);

  vi.mocked(AssistantMessage).mockClear();

  emit(7);

  await expect.poll(rendered).toContainEqual(['b', 'baz']);

  expect(rendered()).not.toContainEqual(['a', 'baz']);
});

test('a gap that can’t be loaded leaves earlier messages loading', async () => {
  const earlier = Promise.withResolvers<Response>();

  stubFetch(({ pathname, searchParams }) => {
    if (!pathname.endsWith('/entries')) {
      return Response.json({ models: [] });
    }

    return searchParams.has('minEntryId')
      ? Response.json({ error: 'foo' }, { status: 500 })
      : earlier.promise;
  });

  const { screen } = await openChat();

  for (const id of [5, 10]) {
    emitChat([replied(id, 'foo')], { before: id - 1 });
  }

  await expect
    .element(screen.getByRole('button', { name: 'Load missing messages' }))
    .toBeInTheDocument();

  expect(
    screen.getByRole('button', { name: 'Load earlier messages' }).query()
  ).toBeNull();

  earlier.resolve(Response.json({ items: [] }));
});

function texts() {
  return vi
    .mocked(AssistantMessage)
    .mock.calls.flatMap(([{ row }]) =>
      row.parts.flatMap((part) => (part.type === 'text' ? [part.text] : []))
    );
}

test('typing and tool updates leave earlier replies alone', async () => {
  stubFetch(() => Response.json({}));

  const { screen } = await openChat();

  emitChat([replied(1, 'foo'), said(2, 'bar'), replied(3, 'baz')], {
    live: { run: {}, tools: [] },
  });

  await expect.element(screen.getByText('baz')).toBeVisible();

  const message = screen.getByLabelText('Message');

  await message.click();

  vi.mocked(AssistantMessage).mockClear();

  FakeEventSource.current?.emit('ops', [
    ['s', ['docs', 'pi.live', 'tools'], [{ callId: 'qux', status: 'running' }]],
  ]);

  await expect.poll(texts).toContain('baz');

  await userEvent.keyboard('q');

  await expect.element(message).toHaveValue('q');

  expect(texts()).not.toContain('foo');
});
