import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  answered,
  call,
  chat,
  create,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { extensions } from '../extensions';

test('the agent manages chats and the trash', async () => {
  const headers = await signIn();

  const target = await create(headers);

  script(
    toolCall('chat_rename', { chat_id: target, title: 'foo' }),
    toolCall('chat_pin', { chat_id: target, pinned: true }),
    toolCall('chat_delete', { chat_id: target }),
    toolCall('trash_list', {}),
    toolCall('trash_restore', { id: target, kind: 'conversation' }),
    toolCall('chat_delete', { chat_id: target }),
    fauxAssistantMessage('bar')
  );

  const managing = await chat(headers, { content: 'baz' });

  script(
    toolCall('trash_purge', { id: target, kind: 'conversation' }, 'qux'),
    fauxAssistantMessage('bar')
  );

  const purged = await answered(headers, [['qux', 'approved']]);

  const [deletedAt] = (await toolOutputs(headers, managing))[3]?.match(
    /\d{4}-\d{2}-\d{2}/
  ) ?? [''];

  expect({
    managing: await toolOutputs(headers, managing),
    purged: await toolOutputs(headers, purged),
    trash: (await call(headers, 'GET', '/trash')).body.items,
  }).toEqual({
    managing: [
      `Renamed chat ${target} to "foo".`,
      'Pinned "foo".',
      'Moved "foo" to the Trash.',
      `[conversation ${target}] foo (deleted ${deletedAt})`,
      `Restored conversation ${target}.`,
      'Moved "foo" to the Trash.',
    ],
    purged: [`Permanently deleted conversation ${target}.`],
    trash: [],
  });
});

test('deleting a project forever asks with everything that goes with it', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const { id } = body.project;

  await call(headers, 'DELETE', `/projects/${id}`);

  script(
    toolCall('trash_purge', { id, kind: 'project' }, 'bar'),
    fauxAssistantMessage('baz')
  );

  const asked = await answered(headers, [['bar', 'denied']]);

  const [item] = (await call(headers, 'GET', '/trash')).body.items;

  expect(await toolDetails(headers, asked)).toEqual([
    {
      approval: {
        action: 'Delete “foo” forever',
        decision: 'denied',
        summary: [
          'The project and its chats, files, and memories will be permanently deleted.',
        ],
      },
      item,
    },
  ]);
});

test('trash dates are shown in the user’s timezone', async () => {
  const headers = await signIn();

  await call(headers, 'PUT', '/schedules/timezone', {
    timezone: 'America/New_York',
  });

  const target = await create(headers);

  script(
    toolCall('chat_delete', { chat_id: target }),
    fauxAssistantMessage('bar')
  );

  await chat(headers, { content: 'baz' });

  await db
    .update(schema.conversation)
    .set({ deletedAt: new Date('2026-01-02T01:00:00Z') })
    .where(eq(schema.conversation.id, target));

  script(toolCall('trash_list', {}), fauxAssistantMessage('bar'));

  expect(
    await toolOutputs(headers, await chat(headers, { content: 'qux' }))
  ).toEqual([`[conversation ${target}] foo (deleted 2026-01-01)`]);
});

test('a purge that finished before a restart reports it again', async () => {
  const approval = {
    action: 'Delete “foo” forever',
    decision: 'approved',
    summary: ['The chat will be permanently deleted.'],
  };

  const item = {
    deletedAt: '2026-01-01T00:00:00.000Z',
    id: 1,
    kind: 'conversation' as const,
    title: 'foo',
  };

  const purge = extensions
    .flatMap((extension) => extension.tools ?? [])
    .find((tool) => tool.name === 'trash_purge');

  const api = {
    conversationId: await create(await signIn()),
    memo: async (name: string) =>
      name === 'purged' ? { approval, item } : undefined,
  } as unknown as ToolExecutionApi;

  expect(
    await purge?.execute(
      { id: 1, kind: 'conversation' },
      api,
      BACKGROUND_CONTEXT
    )
  ).toEqual({
    details: { approval, item },
    output: [{ text: 'Permanently deleted conversation 1.', type: 'text' }],
  });
});
