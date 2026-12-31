import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { userDocs } from '@lab/harness';
import { type Approval, readApproval } from '@lab/protocol/details';
import { expect, onTestFinished, test } from 'bun:test';

import { signIn, signInAdmin } from '../../test/auth';
import {
  answer,
  answered,
  artifactChat,
  call,
  chat,
  create,
  saying,
  settle,
  toolDetails,
  toolOutputs,
  untilAsked,
} from '../../test/client';
import { serveMcp } from '../../test/mcp';
import { prompts, script, toolCall } from '../../test/models';
import { harness } from '../core/harness';
import { conversationOwner } from '../core/records';
import { table } from '../http/table';
import { memory } from './tools';

const DECLINED = 'The user declined to save this memory.';

test('memories and instructions can be managed', async () => {
  const headers = await signIn();

  await call(headers, 'PATCH', '/memory', { instructions: 'foo' });

  const added = await call(headers, 'POST', '/memory', { text: 'bar' });

  const [entry] = added.body.memories;

  expect([
    added.status,
    await call(headers, 'DELETE', `/memory/${entry.id}`),
    await call(headers, 'DELETE', `/memory/${entry.id}`),
  ]).toEqual([
    201,
    {
      body: {
        instructions: 'foo',
        forgotten: {
          memory: { createdAt: entry.createdAt, id: entry.id, text: 'bar' },
        },
        memories: [],
        merges: [],
        referenceChats: false,
      },
      status: 200,
    },
    { body: { error: 'Memory not found' }, status: 404 },
  ]);

  await call(headers, 'PATCH', '/memory', { instructions: '' });
});

test('a forgotten memory is restored as it was', async () => {
  const headers = await signIn();

  const entry = {
    createdAt: 1,
    id: 'foo',
    stale: true,
    text: 'foo',
    updatedAt: 2,
  };

  const restore = (body: object) =>
    call(headers, 'POST', '/memory/restore', body);

  const restored = await restore({
    from: [
      { createdAt: 1, id: 'bar', text: 'bar' },
      { createdAt: 2, id: 'baz', text: 'baz' },
    ],
    memory: entry,
  });

  const { forgotten } = (await call(headers, 'DELETE', '/memory/foo')).body;

  expect([
    await restore(forgotten),
    await restore({ memory: { ...entry, projectId: 2_000_000_000 } }),
  ]).toEqual([restored, { body: { error: 'Project not found' }, status: 404 }]);

  expect(restored.body).toEqual({
    instructions: '',
    memories: [{ ...entry, chat: null, project: null }],
    merges: [{ from: ['bar', 'baz'], id: 'foo', text: 'foo' }],
    referenceChats: false,
  });

  await call(headers, 'DELETE', '/memory/foo');
});

test('a memory can be edited', async () => {
  const headers = await signIn();

  const added = await call(headers, 'POST', '/memory', { text: 'foo' });

  const [entry] = added.body.memories;

  expect([
    await call(headers, 'PATCH', `/memory/${entry.id}`, { text: 'bar' }),
    await call(headers, 'PATCH', '/memory/baz', { text: 'bar' }),
  ]).toEqual([
    {
      body: {
        instructions: '',
        memories: [{ ...entry, text: 'bar', updatedAt: expect.any(Number) }],
        merges: [],
        referenceChats: false,
      },
      status: 200,
    },
    { body: { error: 'Memory not found' }, status: 404 },
  ]);

  await call(headers, 'DELETE', `/memory/${entry.id}`);
});

test('the agent remembers, updates, and forgets facts', async () => {
  const headers = await signIn();

  script(toolCall('remember', { text: 'baz' }), fauxAssistantMessage('foo'));

  const remembered = await chat(headers, { content: 'foo' });

  const [{ id }] = (await call(headers, 'GET', '/memory')).body.memories;

  script(
    toolCall('memory_update', { id, text: 'qux' }),
    toolCall('memory_update', { id: 'bar', text: 'qux' }),
    fauxAssistantMessage('foo')
  );

  const updated = await chat(headers, { content: 'foo' });

  script(toolCall('forget', { id }), fauxAssistantMessage('foo'));

  const forgotten = await chat(headers, { content: 'foo' });

  expect({
    details: [
      ...(await toolDetails(headers, remembered)),
      ...(await toolDetails(headers, updated)),
      ...(await toolDetails(headers, forgotten)),
    ],
    memories: (await call(headers, 'GET', '/memory')).body.memories,
  }).toEqual({
    details: [
      { id, text: 'baz' },
      { id, text: 'qux' },
      {
        error: {
          issues: [],
          kind: 'failed',
          message: 'Memory not found',
        },
      },
      { id, text: 'qux' },
    ],
    memories: [],
  });
});

test('the agent asks before saving once a chat has read outside content', async () => {
  const headers = await signIn();

  const added = await call(headers, 'POST', '/memory', { text: 'foo' });

  const [{ id }] = added.body.memories;

  const saves = [
    toolCall('remember', { text: 'bar' }, 'foo'),
    toolCall('memory_update', { id, text: 'baz' }, 'bar'),
    fauxAssistantMessage('foo'),
  ];

  const run = async (body: object, value: string) => {
    const created = await call(headers, 'POST', '/conversations', {
      content: 'foo',
      ...body,
    });

    await answer(headers, created.body.id, 'foo', value);
    await answer(headers, created.body.id, 'bar', value);
    await settle(created.body.id);

    const { memories } = (await call(headers, 'GET', '/memory')).body;

    return {
      memories: memories.map(({ text }: { text: string }) => text),
      outputs: (await toolOutputs(headers, created.body.id)).slice(-2),
    };
  };

  script(...saves);

  const denied = await run(
    { attachments: [{ name: 'foo', text: 'bar', type: 'file' }] },
    'denied'
  );

  script(toolCall('codemode', { code: 'return 1;' }), ...saves);

  const approved = await run({}, 'approved');

  expect({ approved, denied }).toEqual({
    approved: {
      memories: ['baz', 'bar'],
      outputs: [
        expect.stringMatching(
          /^Remembered \[[0-9a-f]{8}\]: bar\n\nThis is a new fact; it now also appears in your fact list\.$/
        ),
        `Updated [${id}]: baz\n\nYour fact list now shows this version.`,
      ],
    },
    denied: {
      memories: ['foo'],
      outputs: [
        'The user declined to save this memory.',
        'The user declined to change this memory.',
      ],
    },
  });
});

function deletions(decision: Approval['decision']) {
  return [
    { action: 'Forget a memory', decision, summary: ['foo'] },
    { action: 'Delete the “foo” skill', decision, summary: ['bar'] },
    {
      action: 'Delete the “foo” scheduled task',
      decision,
      summary: ['bar', 'baz'],
    },
  ];
}

test('the agent asks before deleting once a chat has read outside content', async () => {
  const headers = await signIn();

  const memories = await call(headers, 'POST', '/memory', { text: 'foo' });

  const skills = await call(headers, 'POST', '/skills', {
    description: 'bar',
    instructions: 'baz',
    name: 'foo',
  });

  script(
    toolCall(
      'schedule_create',
      { cron: '0 9 * * *', description: 'bar', prompt: 'baz', title: 'foo' },
      'foo'
    ),
    fauxAssistantMessage('foo')
  );

  await answered(headers, [['foo', 'approved']]);

  const { tasks } = (await call(headers, 'GET', '/schedules')).body;

  const run = async (value: string) => {
    script(
      toolCall('connector_list', {}),
      toolCall('forget', { id: memories.body.memories[0].id }, 'foo'),
      toolCall('skill_delete', { id: skills.body.skills[0].id }, 'bar'),
      toolCall('schedule_delete', { id: tasks[0].id }, 'baz'),
      fauxAssistantMessage('foo')
    );

    const id = await answered(headers, [
      ['foo', value],
      ['bar', value],
      ['baz', value],
    ]);

    const left = await Promise.all([
      call(headers, 'GET', '/memory'),
      call(headers, 'GET', '/skills'),
      call(headers, 'GET', '/schedules'),
    ]);

    return {
      approvals: (await toolDetails(headers, id))
        .slice(1)
        .map((details) => readApproval(details)),
      left: [
        left[0].body.memories.length,
        left[1].body.skills.length,
        left[2].body.tasks.length,
      ],
      outputs: (await toolOutputs(headers, id)).slice(1),
    };
  };

  expect([await run('denied'), await run('approved')]).toEqual([
    {
      approvals: deletions('denied'),
      left: [1, 1, 1],
      outputs: [
        'The user declined to forget this memory.',
        'The user declined to delete this skill.',
        'The user declined to delete this task.',
      ],
    },
    {
      approvals: deletions('approved'),
      left: [0, 0, 0],
      outputs: [
        `Forgot [${memories.body.memories[0].id}].`,
        `Deleted the skill [${skills.body.skills[0].id}] foo.`,
        `Deleted [${tasks[0].id}] foo: bar (0 9 * * *, ${tasks[0].timezone}, next run ${tasks[0].nextRunAt}).`,
      ],
    },
  ]);
});

test('what a connector says counts as outside content', async () => {
  const headers = await signInAdmin();

  const server = serveMcp();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: server.url,
  });

  onTestFinished(async () => {
    const { connectors } = (await call(headers, 'GET', '/connectors')).body;

    for (const { id } of connectors) {
      await call(headers, 'DELETE', `/connectors/${id}`);
    }

    await server.stop();
  });

  const calls: Parameters<typeof toolCall>[] = [
    ['connector_list', {}],
    ['tool_search', { query: 'foo' }],
    ['connector_update', { id: body.connectors[0].id, name: 'Bar' }],
  ];

  for (const [name, args] of calls) {
    script(
      toolCall(name, args),
      toolCall('remember', { text: 'foo' }, 'bar'),
      fauxAssistantMessage('baz')
    );

    const id = await answered(headers, [['bar', 'denied']]);

    expect((await toolOutputs(headers, id)).at(-1)).toBe(DECLINED);
  }

  script(
    toolCall('connector_add', { name: 'Baz', url: server.url }, 'foo'),
    toolCall('remember', { text: 'foo' }, 'bar'),
    fauxAssistantMessage('baz')
  );

  const id = await answered(headers, [
    ['foo', 'approved'],
    ['bar', 'denied'],
  ]);

  expect((await toolOutputs(headers, id)).at(-1)).toBe(DECLINED);
});

async function copyAndSave(headers: Headers, source: number) {
  const { id } = (
    await call(headers, 'POST', `/conversations/${source}/artifacts/bar/copy`)
  ).body;

  await settle();

  script(
    toolCall('remember', { text: 'foo' }, 'bar'),
    fauxAssistantMessage('baz')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'foo',
  });

  return id;
}

test('a copied app counts as outside content unless it is your own', async () => {
  const [owner, member] = [await signIn(), await signIn()];

  const { user } = (await call(member, 'GET', '/auth/get-session')).body;

  script(
    toolCall('artifact_create', { content: 'foo', id: 'bar', title: 'Baz' }),
    fauxAssistantMessage('qux')
  );

  const shared = await chat(owner, { content: '@Lab foo', people: [user.id] });

  const own = await copyAndSave(owner, await artifactChat(owner));

  await settle(own);

  const { memories } = (await call(owner, 'GET', '/memory')).body;

  expect(memories.map(({ text }: { text: string }) => text)).toEqual(['foo']);

  const ours = await copyAndSave(owner, shared);

  await answer(owner, ours, 'bar', 'denied');
  await settle(ours);

  const theirs = await copyAndSave(member, shared);

  await answer(member, theirs, 'bar', 'denied');
  await settle(theirs);

  const again = await copyAndSave(member, theirs);

  await answer(member, again, 'bar', 'denied');
  await settle(again);

  expect([
    (await toolOutputs(owner, ours)).at(-1),
    (await toolOutputs(member, theirs)).at(-1),
    (await toolOutputs(member, again)).at(-1),
  ]).toEqual([DECLINED, DECLINED, DECLINED]);
});

test('a memory links to the chat it came from until the chat is deleted', async () => {
  const headers = await signIn();

  script(toolCall('remember', { text: 'foo' }), fauxAssistantMessage('foo'));

  const id = await chat(headers, { content: 'foo' });

  const source = async () =>
    (await call(headers, 'GET', '/memory')).body.memories[0].chat;

  const linked = await source();

  await call(headers, 'DELETE', `/conversations/${id}`);

  expect([linked, await source()]).toEqual([{ id, title: 'foo' }, null]);
});

test('a project memory is only used in its project and goes with it', async () => {
  const headers = await signIn();

  const { project } = (
    await call(headers, 'POST', '/projects', { name: 'foo' })
  ).body;

  script(
    toolCall('remember', { project_id: project.id, text: 'bar' }),
    fauxAssistantMessage('foo')
  );

  await chat(headers, { content: 'foo', projectId: project.id });

  script(
    toolCall('remember', { project_id: project.id + 1000, text: 'baz' }),
    fauxAssistantMessage('foo')
  );

  const unknown = await chat(headers, { content: 'foo' });

  prompts.length = 0;

  await chat(headers, { content: 'foo', projectId: project.id });
  await chat(headers, { content: 'foo' });

  const listed = async () =>
    (await call(headers, 'GET', '/memory')).body.memories.map(
      (entry: { project: unknown; text: string }) => [entry.text, entry.project]
    );

  const saved = await listed();

  await call(headers, 'DELETE', `/projects/${project.id}`);

  const trashed = await listed();

  await call(headers, 'POST', `/trash/project/${project.id}/restore`);

  const restored = await listed();

  await call(headers, 'DELETE', `/projects/${project.id}`);
  await call(headers, 'DELETE', `/trash/project/${project.id}`);

  const ownerId = await conversationOwner(await create(headers));

  expect({
    kept: (
      await harness().snapshot(
        userDocs.memory,
        ownerId ?? '',
        BACKGROUND_CONTEXT
      )
    )?.memories,
    missing: await call(headers, 'POST', '/memory', {
      projectId: project.id,
      text: 'foo',
    }),
    prompts: prompts.map((prompt) =>
      prompt.memory?.includes(
        "Things you remember only for this chat's project:\n- ["
      )
    ),
    restored,
    saved,
    trashed,
    unknown: await toolOutputs(headers, unknown),
  }).toEqual({
    kept: [],
    missing: { body: { error: 'Project not found' }, status: 404 },
    prompts: [true, undefined],
    restored: [['bar', { id: project.id, name: 'foo' }]],
    saved: [['bar', { id: project.id, name: 'foo' }]],
    trashed: [],
    unknown: ['Project not found'],
  });
});

test('a memory stays in the project you approved it for', async () => {
  const headers = await signIn();

  const [first, second] = [
    (await call(headers, 'POST', '/projects', { name: 'foo' })).body.project.id,
    (await call(headers, 'POST', '/projects', { name: 'bar' })).body.project.id,
  ];

  script(
    toolCall('remember', { project_id: first, text: 'baz' }, 'qux'),
    fauxAssistantMessage('foo')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    attachments: [{ name: 'foo', text: 'bar', type: 'file' }],
    content: 'foo',
    projectId: first,
  });

  await untilAsked(headers, body.id, 'qux');
  await call(headers, 'PATCH', `/conversations/${body.id}`, {
    projectId: second,
  });
  await answer(headers, body.id, 'qux', 'approved');
  await settle(body.id);

  const { memories } = (await call(headers, 'GET', '/memory')).body;

  expect(memories.map(({ project }: { project: unknown }) => project)).toEqual([
    { id: first, name: 'foo' },
  ]);
});

test('the agent saves, reads, and clears the details of a memory', async () => {
  const headers = await signIn();

  script(
    toolCall('remember', { details: ' bar ', text: 'foo' }),
    fauxAssistantMessage('foo')
  );

  await chat(headers, { content: 'foo' });

  const [{ id }] = (await call(headers, 'GET', '/memory')).body.memories;

  script(
    toolCall('memory_read', { id }),
    toolCall('memory_update', { details: '', id }),
    toolCall('memory_read', { id }),
    toolCall('memory_read', { id: 'bar' }),
    toolCall('memory_update', { id }),
    fauxAssistantMessage('foo')
  );

  expect(
    await toolOutputs(headers, await chat(headers, { content: 'foo' }))
  ).toEqual([
    'foo\n\nbar',
    `Updated [${id}]: foo\n\nYour fact list now shows this version.`,
    'foo\n\nThis memory has no details.',
    'Memory not found',
    'Pass a text or details to change',
  ]);
});

test('instructions and memories are added to the prompt', async () => {
  const [section] = memory.sections ?? [];

  const conversationId = await create(await signIn());

  const render = (doc: unknown) =>
    section?.render(
      {
        conversationId,
        read: { snapshot: async () => doc },
      } as unknown as Parameters<NonNullable<typeof section>['render']>[0],
      BACKGROUND_CONTEXT
    );

  expect([
    await render(undefined),
    await render({ instructions: '', memories: [] }),
    await render({
      instructions: 'foo',
      memories: [
        { createdAt: 0, id: 'bar', text: 'baz' },
        {
          createdAt: 0,
          details: 'foo',
          id: 'qux',
          text: 'quux',
          updatedAt: 86_400_000,
        },
      ],
    }),
  ]).toEqual([
    undefined,
    undefined,
    "The user's custom instructions:\nfoo\n\nThings you remember about the user, with their ids for the memory_update and forget tools and the day each was saved or last changed. Use one only when it helps with what the user is asking, and do not bring up the others. When one has details that would help, read them with memory_read:\n- [bar] baz (1970-01-01)\n- [qux] quux (1970-01-02, has details)",
  ]);
});

test('commands say what happened to memories', async () => {
  const headers = await signIn();

  const say = saying(headers);

  const added = await say('memory_add', 'POST', '/memory', { text: 'foo' });

  const { body } = await call(headers, 'GET', '/memory');

  const { id } = body.memories[0];

  const path = `/memory/${id}`;

  expect([
    added,
    await say('memory_instruct', 'PATCH', '/memory', { instructions: 'baz' }),
    await say('memory_use_chats', 'PATCH', '/memory', { referenceChats: true }),
    await say('memory_ignore_chats', 'PATCH', '/memory', {
      referenceChats: false,
    }),
    await say('memory_edit', 'PATCH', path, { text: 'bar' }),
    await say('memory_list', 'GET', '/memory'),
    await say('memory_clear_instructions', 'PATCH', '/memory', {
      instructions: '',
    }),
    await say('memory_forget', 'DELETE', path),
    await say('memory_list', 'GET', '/memory'),
  ]).toEqual([
    'Remembered it',
    'Changed your instructions',
    'Lab can look at your other chats',
    'Lab doesn’t look at your other chats',
    'Changed the memory',
    `${table(['Memory', 'Project', 'What it says'], [[id, '', 'bar']], '')}\n\nLab doesn’t look at your other chats\n\nYour instructions:\nbaz`,
    'Cleared your instructions',
    'Forgot it',
    'Lab doesn’t remember anything yet\n\nLab doesn’t look at your other chats',
  ]);
});
