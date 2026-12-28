import { AssistantMessage } from '@/components/chat/assistant-message';
import { Choose } from '@/lib/chat/choose';
import {
  FakeEventSource,
  renderWithRouter,
  stubChat,
  stubFetch,
} from '@/test/helpers';
import { type ComponentProps, use } from 'react';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import '@/index.css';

import { Conversation } from './conversation';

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

function reply(id: number, text: string) {
  return {
    conversationId: 1,
    id,
    kind: 'pi.assistant',
    model: [
      { content: [{ text, type: 'text' }], role: 'assistant', timestamp: 0 },
    ],
  };
}

function texts() {
  return vi
    .mocked(AssistantMessage)
    .mock.calls.flatMap(([{ parts }]) =>
      parts.flatMap((part) => (part.type === 'text' ? [part.text] : []))
    );
}

test('typing and tool updates leave earlier replies alone', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  stubFetch(() => Response.json({}));

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': { run: {}, tools: [] } },
    entries: [
      reply(1, 'foo'),
      {
        conversationId: 1,
        data: { text: 'bar' },
        id: 2,
        kind: 'lab.message',
        model: [{ content: 'bar', role: 'user', timestamp: 0 }],
      },
      reply(3, 'baz'),
    ],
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

function messages(from: number, count: number) {
  return Array.from({ length: count }, (_, index) => ({
    conversationId: 1,
    data: { text: `foo ${from + index}` },
    id: from + index,
    kind: 'lab.message',
  }));
}

test('loading earlier messages leaves the ones on screen where they are', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const page = Promise.withResolvers<Response>();

  stubFetch(({ pathname }) =>
    pathname.endsWith('/entries') ? page.promise : Response.json({ models: [] })
  );

  const { screen } = await renderWithRouter(() => (
    <div className='flex h-100 flex-col'>
      <Conversation id={1} />
    </div>
  ));

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    before: 50,
    conversation: { id: 1 },
    docs: {},
    entries: messages(51, 20),
  });

  const message = screen.getByText('foo 52');

  await expect.element(message).toBeInTheDocument();

  const viewport = screen.getByRole('region', { name: 'Transcript' }).element();

  viewport.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
  viewport.scrollTop = 0;

  await expect.element(message).toBeInViewport();

  const top = () => Math.round(message.element().getBoundingClientRect().top);

  const before = top();

  page.resolve(Response.json({ items: messages(11, 40).toReversed() }));

  await expect.element(screen.getByText('foo 11')).toBeInTheDocument();
  await expect.poll(top).toBe(before);
});
