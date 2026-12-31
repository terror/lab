import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import type { ToolExecutionApi } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  answer,
  answered,
  call,
  chat,
  create,
  settle,
  toolDetails,
  toolOutputs,
  untilAsked,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { extensions } from '../extensions';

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

  expect(await toolDetails(headers, asked)).toEqual([
    {
      approval: {
        action: 'Delete “foo” forever',
        decision: 'denied',
        summary: [
          'The project and its chats, files, and memories will be permanently deleted.',
        ],
      },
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

test.each([
  ['deleted', 'Permanently deleted'],
  ['restored', 'Not in the Trash'],
])(
  'after a restart, the agent knows whether a chat was %s',
  async (happened, said) => {
    const headers = await signIn();

    const id = await create(headers);

    await call(headers, 'DELETE', `/conversations/${id}`);

    const [item] = (await call(headers, 'GET', '/trash')).body.items;

    const path = `/trash/conversation/${id}`;

    await (happened === 'deleted'
      ? call(headers, 'DELETE', path)
      : call(headers, 'POST', `${path}/restore`));

    const purge = extensions
      .flatMap((extension) => extension.tools ?? [])
      .find((tool) => tool.name === 'trash_purge');

    const api = {
      callId: 'foo',
      commit: async () => undefined,
      conversationId: await create(headers),
      details: async () => undefined,
      memo: async (name: string, ...given: unknown[]) =>
        given.length === 1
          ? name === 'before'
            ? {
                approval: {
                  request: { action: 'bar', summary: [] },
                  when: 'always',
                },
                done: { item },
              }
            : undefined
          : given[0],
      watchDoc: async () => ({
        stop: async () => undefined,
        value: { answers: { foo: 'approved' } },
      }),
    } as unknown as ToolExecutionApi;

    expect(
      await purge?.execute(
        { id, kind: 'conversation' },
        api,
        BACKGROUND_CONTEXT
      )
    ).toMatchObject({
      output: [{ text: expect.stringMatching(new RegExp(`^${said}`)) }],
    });
  }
);

function emptyTrash() {
  script(toolCall('trash_empty', {}, 'qux'), fauxAssistantMessage('bar'));
}

test('emptying the trash deletes only what was in it when you were asked', async () => {
  const headers = await signIn();

  const trash = async () => {
    const id = await create(headers);

    await call(headers, 'DELETE', `/conversations/${id}`);

    return id;
  };

  const items = async () => (await call(headers, 'GET', '/trash')).body.items;

  await trash();

  const { body } = await call(headers, 'POST', '/projects', { name: 'bar' });

  await call(headers, 'DELETE', `/projects/${body.project.id}`);

  const listed = await items();

  emptyTrash();

  const denied = await answered(headers, [['qux', 'denied']]);

  const kept = await items();

  emptyTrash();

  const { body: asked } = await call(headers, 'POST', '/conversations', {
    content: 'baz',
  });

  await untilAsked(headers, asked.id, 'qux');

  const later = await trash();

  await answer(headers, asked.id, 'qux', 'approved');
  await settle(asked.id);

  const approval = {
    action: 'Empty the Trash',
    summary: [
      '“bar” and “foo”',
      '2 items will be permanently deleted, with everything in the deleted projects. Any apps they made stay in your Library.',
    ],
  };

  expect({
    approved: await toolDetails(headers, asked.id),
    denied: await toolDetails(headers, denied),
    kept,
    left: (await items()).map(({ id }: { id: number }) => id),
    outputs: await toolOutputs(headers, asked.id),
  }).toEqual({
    approved: [
      { approval: { ...approval, decision: 'approved' }, items: listed },
    ],
    denied: [{ approval: { ...approval, decision: 'denied' } }],
    kept: listed,
    left: [later],
    outputs: ['Permanently deleted “bar” and “foo”.'],
  });
});

test('emptying the trash says what you restored while it asked', async () => {
  const headers = await signIn();

  const trash = async (title: string) => {
    const id = await create(headers);

    await call(headers, 'PATCH', `/conversations/${id}`, { title });
    await call(headers, 'DELETE', `/conversations/${id}`);

    return id;
  };

  const restored = await trash('foo');
  const deleted = await trash('bar');

  await settle();

  const listed = (await call(headers, 'GET', '/trash')).body.items;

  emptyTrash();

  const { body: asked } = await call(headers, 'POST', '/conversations', {
    content: 'baz',
  });

  await untilAsked(headers, asked.id, 'qux');

  await call(headers, 'POST', `/trash/conversation/${restored}/restore`);
  await call(headers, 'DELETE', `/trash/conversation/${deleted}`);

  await answer(headers, asked.id, 'qux', 'approved');
  await settle(asked.id);

  const [details] = await toolDetails(headers, asked.id);

  expect({
    items: (details as { items: unknown }).items,
    outputs: await toolOutputs(headers, asked.id),
  }).toEqual({
    items: listed.filter(({ id }: { id: number }) => id === deleted),
    outputs: [
      'Permanently deleted “bar”. Left “foo” alone, no longer in the Trash.',
    ],
  });
});
