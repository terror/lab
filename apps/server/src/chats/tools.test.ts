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
  entries,
  settle,
  toolDetails,
  toolOutputs,
  untilAsked,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { person, status } from '../../test/people';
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

test('Lab shares a chat, or takes people out of it, only once you approve', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await create(owner.headers);

  await settle();

  const ask = async (shared: boolean, decision: string) => {
    script(
      toolCall(
        'chat_share',
        { chat_id: id, people: [member.name], shared },
        'qux'
      ),
      fauxAssistantMessage('bar')
    );

    const asked = await answered(owner.headers, [['qux', decision]]);

    return {
      details: await toolDetails(owner.headers, asked),
      outputs: await toolOutputs(owner.headers, asked),
      status: await status(member.headers, 'GET', `/conversations/${id}`),
    };
  };

  const approval = {
    action: `Share “foo” with ${member.name}`,
    summary: [
      'They can read the whole chat, including what Lab looked up, and write in it. You can’t make it private again.',
    ],
  };

  const target = { id, pinned: false, title: 'foo' };

  expect([
    await ask(true, 'denied'),
    await ask(true, 'approved'),
    await ask(false, 'approved'),
  ]).toEqual([
    {
      details: [{ approval: { ...approval, decision: 'denied' } }],
      outputs: ['The user declined to change who is in it.'],
      status: 404,
    },
    {
      details: [
        {
          approval: { ...approval, decision: 'approved' },
          chat: target,
          people: [member.name],
        },
      ],
      outputs: [`"foo" is shared with ${member.name}.`],
      status: 200,
    },
    {
      details: [
        {
          approval: {
            action: `Remove ${member.name} from “foo”`,
            decision: 'approved',
            summary: ['They can’t read or write in it any more.'],
          },
          chat: target,
          people: [],
        },
      ],
      outputs: ['Nobody else is in "foo" now.'],
      status: 404,
    },
  ]);
});

function share(chat_id: number, people: string[], shared: boolean) {
  return toolCall('chat_share', { chat_id, people, shared });
}

test('sharing a chat says why it can’t', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const [mine, theirs] = await Promise.all([
    create(owner.headers),
    create(member.headers),
  ]);

  script(
    share(theirs, ['bar'], true),
    share(mine, ['bar'], false),
    share(mine, ['bar'], true),
    fauxAssistantMessage('baz')
  );

  const id = await chat(owner.headers, { content: 'foo' });

  script(share(id, ['bar'], true), fauxAssistantMessage('baz'));

  await call(owner.headers, 'POST', `/conversations/${id}/messages`, {
    content: 'foo',
  });

  await settle(id);

  const [missing, unshared, unknown, answering] = await toolOutputs(
    owner.headers,
    id
  );

  expect({
    answering,
    missing,
    unknown: unknown?.split('. ')[0],
    unshared,
  }).toEqual({
    answering:
      'This chat can’t be shared while you are answering in it. The user can share it from its menu.',
    missing: 'No chat has that id.',
    unknown: 'No one person here is called "bar"',
    unshared: 'That chat is not shared.',
  });
});

test('Lab forks a chat, and the one it is in up to what you just asked', async () => {
  const headers = await signIn();

  const other = await create(headers);

  script(fauxAssistantMessage('foo'));

  const id = await chat(headers, { content: 'bar' });

  const texts = async (chat_id: number) =>
    (await entries(headers, chat_id)).flatMap(({ model }) =>
      (model ?? []).map(({ content, role }) => [
        role,
        typeof content === 'string'
          ? content
          : (content as { text?: string }[]).map(({ text }) => text).join(''),
      ])
    );

  const ask = async (...calls: ReturnType<typeof toolCall>[]) => {
    script(...calls, fauxAssistantMessage('baz'));

    await call(headers, 'POST', `/conversations/${id}/messages`, {
      content: 'qux',
    });

    await settle(id);

    return toolOutputs(headers, id);
  };

  const outputs = await ask(
    toolCall('chat_fork', {}),
    toolCall('chat_fork', { chat_id: other }),
    toolCall('chat_fork', { chat_id: 1_000_000 })
  );

  const [here = 0, there = 0] = outputs.map((output) =>
    Number(/new chat (\d+)/.exec(output)?.[1])
  );

  script(toolCall('chat_fork', {}), fauxAssistantMessage('baz'));

  const empty = await chat(headers, { content: 'foo' });

  expect({
    empty: await toolOutputs(headers, empty),
    here: await texts(here),
    outputs,
    there: await texts(there),
  }).toEqual({
    empty: ['There is nothing in this chat to fork yet.'],
    here: [
      ['user', 'bar'],
      ['system', ''],
      ['assistant', 'foo'],
    ],
    outputs: [
      `Forked "foo" into the new chat ${here}.`,
      `Forked "foo" into the new chat ${there}.`,
      'No chat has that id.',
    ],
    there: await texts(other),
  });
});
