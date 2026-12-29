import {
  FakeEventSource,
  renderWithRouter,
  requestUrl,
  stubFetch,
} from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '@/index.css';

import { Conversation } from './conversation';

const sources = new Map<string, FakeEventSource>();

class Source extends FakeEventSource {
  constructor(url: string | URL) {
    super(url);

    sources.set(requestUrl(url).pathname, this);
  }
}

function emit(path: string, entries: unknown[]) {
  sources.get(path)?.emit('value', {
    conversation: { id: 1 },
    docs: { 'pi.live': {} },
    entries,
  });
}

const subagents = [
  { id: 2, status: 'done', summary: 'qux', title: 'foo' },
  { id: 3, status: 'running', title: 'bar' },
  { id: 4, status: 'failed', summary: 'bob', title: 'baz' },
];

const chat = [
  {
    conversationId: 1,
    id: 1,
    kind: 'pi.assistant',
    model: [
      {
        content: [
          { arguments: {}, id: 'a', name: 'delegate', type: 'toolCall' },
        ],
        role: 'assistant',
        timestamp: 0,
      },
    ],
  },
  {
    conversationId: 1,
    id: 2,
    kind: 'pi.tool',
    model: [
      {
        content: [{ text: 'qux', type: 'text' }],
        details: { subagents },
        isError: false,
        role: 'toolResult',
        timestamp: 0,
        toolCallId: 'a',
        toolName: 'delegate',
      },
    ],
  },
];

const thread = (words: number) => [
  {
    conversationId: 2,
    id: 1,
    kind: 'pi.user',
    model: [{ content: 'foo '.repeat(words), role: 'user', timestamp: 0 }],
  },
  {
    conversationId: 2,
    id: 2,
    kind: 'pi.assistant',
    model: [
      {
        content: [{ text: 'qux', type: 'text' }],
        role: 'assistant',
        timestamp: 0,
      },
    ],
  },
];

async function open(width: number, entries = chat, words = 400) {
  await page.viewport(width, 800);

  sources.clear();

  vi.stubGlobal('EventSource', Source);

  stubFetch(() => Response.json({}));

  const onAgent = vi.fn();

  const { screen } = await renderWithRouter(() => (
    <Conversation agent={2} id={1} onAgent={onAgent} />
  ));

  await expect
    .poll(() => [...sources.keys()].toSorted())
    .toEqual([
      '/api/conversations/1/events',
      '/api/conversations/1/subagents/2/events',
    ]);

  emit('/api/conversations/1/events', entries);

  if (words > 0) {
    emit('/api/conversations/1/subagents/2/events', thread(words));
  }

  return {
    onAgent,
    pane: screen.getByRole('region', { name: 'Subagent' }),
    screen,
  };
}

test('a subagent opens beside its chat as a read-only thread that steps through its lanes', async () => {
  const { onAgent, pane, screen } = await open(1280);

  await expect.element(pane.getByText('Brief from Lab')).toBeVisible();

  await pane.getByRole('button', { name: 'Show more' }).click();

  await expect
    .element(pane.getByRole('button', { name: 'Show less' }))
    .toBeVisible();

  const header = pane.element().querySelector('header')?.textContent;

  const footer = pane.element().querySelector('footer')?.textContent;

  const current = screen
    .getByRole('button', { name: /^(foo|bar|baz)/ })
    .elements()
    .map((lane) => lane.getAttribute('aria-current'));

  await pane.getByRole('button', { name: 'Next subagent' }).click();
  await pane.getByRole('button', { name: 'Previous subagent' }).click();
  await screen.getByRole('button', { name: /^bar/ }).click();
  await pane.getByRole('button', { name: 'Close' }).click();

  expect({
    calls: onAgent.mock.calls,
    current,
    footer,
    header,
  }).toEqual({
    calls: [[3], [4], [3], [undefined]],
    current: ['true', null, null],
    footer: 'Read-only. Lab has this subagent’s report.',
    header: 'fooDone· Subagent of this chat1 of 3',
  });
});

test('a brief can be expanded once the pane is narrow enough to cut it', async () => {
  const { pane } = await open(2400, chat, 36);

  const more = pane.getByRole('button', { name: 'Show more' });

  await expect.element(pane.getByText('Brief from Lab')).toBeVisible();
  await expect.element(more).not.toBeInTheDocument();

  await page.viewport(1280, 800);

  await expect.element(more).toBeVisible();
});

test('a subagent whose call is not loaded does not claim to be running', async () => {
  const { pane } = await open(1280, []);

  await expect.element(pane.getByText('Brief from Lab')).toBeVisible();

  expect({
    footer: pane.element().querySelector('footer')?.textContent,
    header: pane.element().querySelector('header')?.textContent,
  }).toEqual({
    footer: 'Read-only.',
    header: 'SubagentSubagent of this chat',
  });
});

test('a subagent says its messages are loading', async () => {
  const { pane } = await open(1280, chat, 0);

  await expect.element(pane.getByText('Loading messages')).toBeInTheDocument();
});

test('a subagent moves to a sheet when its chat has no room beside it', async () => {
  const { pane, screen } = await open(1280);

  await expect.element(pane.getByText('Brief from Lab')).toBeVisible();

  const beside = page.getByRole('dialog').query();

  screen.container.style.width = '700px';

  await expect
    .element(page.getByRole('dialog').getByText('Brief from Lab'))
    .toBeVisible();

  expect(beside).toBe(null);
});

test('on a phone a subagent opens in a sheet that Escape closes', async () => {
  const { onAgent } = await open(414);

  await expect
    .element(page.getByRole('dialog').getByText('Brief from Lab'))
    .toBeVisible();

  await userEvent.keyboard('{Escape}');

  await expect.poll(() => onAgent.mock.calls).toEqual([[undefined]]);
});
