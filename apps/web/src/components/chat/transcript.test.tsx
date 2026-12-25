import { AssistantMessage } from '@/components/chat/assistant-message';
import { FakeEventSource, renderWithRouter, stubChat } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Conversation } from './conversation';

vi.mock('@/components/chat/assistant-message', async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import('@/components/chat/assistant-message')
    >();

  return {
    ...original,
    AssistantMessage: vi.fn(original.AssistantMessage),
  };
});

function entry(id: number, kind: string, message: object) {
  return { conversationId: 1, id, kind, model: [{ timestamp: 0, ...message }] };
}

function turn(id: number, callId: string) {
  return [
    entry(id, 'pi.user', { content: 'foo', role: 'user' }),
    entry(id + 1, 'pi.assistant', {
      content: [{ arguments: {}, id: callId, name: 'bar', type: 'toolCall' }],
      role: 'assistant',
    }),
    entry(id + 2, 'pi.tool', {
      content: 'baz',
      isError: false,
      role: 'toolResult',
      toolCallId: callId,
    }),
    entry(id + 3, 'pi.assistant', {
      content: [{ text: callId, type: 'text' }],
      role: 'assistant',
    }),
  ];
}

function rendered() {
  return vi
    .mocked(AssistantMessage)
    .mock.calls.flatMap(([{ parts, results }]) =>
      parts.flatMap((part) =>
        part.type === 'toolCall'
          ? [[part.id, results.get(part.id)?.output]]
          : []
      )
    );
}

test('a new tool result renders only the reply it belongs to', async () => {
  stubChat({ running: true });

  await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  const entries = [...turn(1, 'a'), ...turn(5, 'b')];

  const emit = (count: number) =>
    FakeEventSource.current?.emit('value', {
      conversation: { id: 1 },
      docs: { 'pi.live': { run: {} } },
      entries: entries.slice(0, count),
    });

  emit(6);

  await expect.poll(rendered).toContainEqual(['a', 'baz']);

  await new Promise((resolve) => setTimeout(resolve, 200));

  vi.mocked(AssistantMessage).mockClear();

  emit(7);

  await expect.poll(rendered).toContainEqual(['b', 'baz']);

  expect(rendered()).not.toContainEqual(['a', 'baz']);
});
