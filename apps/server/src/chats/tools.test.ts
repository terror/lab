import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  answered,
  call,
  chat,
  create,
  entries,
  settle,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { person, status } from '../../test/people';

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
    share(theirs, [owner.name], true),
    share(mine, [owner.name], false),
    share(mine, [owner.name], true),
    fauxAssistantMessage('baz')
  );

  const id = await chat(owner.headers, { content: 'foo' });

  script(share(id, [owner.name], true), fauxAssistantMessage('baz'));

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
    missing: 'Chat not found',
    unknown: `No one person here is called "${owner.name}"`,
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
      'Chat not found',
    ],
    there: await texts(other),
  });
});
