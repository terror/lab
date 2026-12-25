import {
  FakeEventSource,
  renderWithRouter,
  sent,
  stubFetch,
} from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Conversation } from './conversation';

test('the plan shows under the turn that wrote it and locks when the run ends', async () => {
  vi.stubGlobal('EventSource', FakeEventSource);

  const fetch = stubFetch(({ pathname }) => {
    if (pathname.endsWith('/plan')) {
      return new Response(null, { status: 204 });
    }

    return Response.json(
      pathname.endsWith('/entries') ? { items: [] } : { models: [] }
    );
  });

  const { screen } = await renderWithRouter(() => <Conversation id={1} />);

  await expect.poll(() => FakeEventSource.current).toBeDefined();

  FakeEventSource.current?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': { run: {} } },
    entries: [
      {
        conversationId: 1,
        id: 2,
        kind: 'pi.assistant',
        model: [
          {
            content: [
              {
                arguments: {},
                id: 'bar',
                name: 'plan_update',
                type: 'toolCall',
              },
            ],
            role: 'assistant',
            timestamp: 0,
          },
        ],
      },
    ],
  });

  FakeEventSource.current?.emit('plan', {
    author: 'agent',
    callId: 'bar',
    steps: [{ status: 'pending', text: 'foo' }],
  });

  await screen.getByRole('checkbox', { name: 'foo' }).click();

  FakeEventSource.current?.emit('ops', [['s', ['docs', 'pi.live'], {}]]);

  await expect
    .element(screen.getByRole('checkbox', { name: 'foo' }))
    .toBeDisabled();

  expect(sent(fetch, 'PUT')).toEqual([
    [
      'PUT',
      '/api/conversations/1/plan',
      JSON.stringify({ steps: [{ status: 'done', text: 'foo' }] }),
    ],
  ]);
});
