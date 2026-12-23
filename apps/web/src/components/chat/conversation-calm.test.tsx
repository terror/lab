import { Choose } from '@/lib/chat/choose';
import { FakeEventSource, renderWithQuery, stubFetch } from '@/test/helpers';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { type ComponentProps, use } from 'react';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Conversation } from './conversation';

const rendered = vi.hoisted(() => new Array<string>());

vi.mock('./assistant-message', async (original) => {
  const module = await original<typeof import('./assistant-message')>();

  return {
    ...module,
    AssistantMessage: ({
      parts,
    }: ComponentProps<typeof module.AssistantMessage>) => {
      use(Choose);

      const [part] = parts;

      const text = part?.type === 'text' ? part.text : '';

      rendered.push(text);

      return text;
    },
  };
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

test('typing and tool updates leave earlier replies alone', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  stubFetch(() => Response.json({}));

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({ component: () => <Conversation id={1} /> }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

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

  rendered.length = 0;

  FakeEventSource.current?.emit('ops', [
    ['s', ['docs', 'pi.live', 'tools'], [{ callId: 'qux', status: 'running' }]],
  ]);

  await expect.poll(() => rendered).toContain('baz');

  await userEvent.keyboard('q');

  await expect.element(message).toHaveValue('q');

  expect(rendered).not.toContain('foo');
});
