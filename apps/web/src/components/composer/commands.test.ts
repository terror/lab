import { expect, test, vi } from 'vitest';

import { type CommandContext, commandsFor } from './commands';

const context = {
  computer: { change: vi.fn(), now: 'cloud' },
  conversationId: 1,
  lastReply: 'foo',
  model: { change: vi.fn(), name: 'bar' },
  newChat: vi.fn(),
  sideChat: vi.fn(),
} satisfies CommandContext;

const names = (available: CommandContext) =>
  commandsFor(available).map(({ name }) => name);

test('commands are offered only where they apply', () => {
  expect([
    names(context),
    names({ ...context, computer: { change: vi.fn(), now: 'mac' } })[3],
    names({ conversationId: 1 }),
    names({}),
  ]).toEqual([
    [
      'Summarize this chat',
      'Copy the last answer',
      'Ask on the side',
      'Switch to your Mac',
      'Change the model',
      'Start a new chat',
    ],
    'Switch to Lab’s computer',
    ['Summarize this chat'],
    [],
  ]);
});

test('commands act on the chat', async () => {
  const write = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue(undefined);

  const { newChat, sideChat } = context;

  const messages = [];

  for (const { id, run } of commandsFor(context)) {
    if (id !== 'compact') {
      messages.push(await run());
    }
  }

  expect({
    calls: [
      write,
      sideChat,
      context.computer.change,
      context.model.change,
      newChat,
    ].map(({ mock }) => mock.calls),
    messages,
  }).toEqual({
    calls: [[['foo']], [[]], [[]], [[]], [[]]],
    messages: [
      'Copied the last answer.',
      undefined,
      undefined,
      undefined,
      undefined,
    ],
  });
});
