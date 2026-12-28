import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { afterEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import { call, chat } from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { env } from '../env';
import { useSandboxProvider } from './active-provider';

afterEach(() => {
  useSandboxProvider(undefined);
});

test('the computer can be stopped, reset, and cleaned up from the trash', async () => {
  const headers = await signIn();

  const provider = memoryProvider();

  useSandboxProvider(provider);

  script(
    toolCall('sandbox_write', { content: 'foo', path: 'bar.txt' }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  const running = (await call(headers, 'GET', '/computer')).body;

  const network = await call(headers, 'PATCH', '/computer', {
    network: 'none',
  });

  await call(headers, 'POST', '/computer/stop');

  const stopped = (await call(headers, 'GET', '/computer')).body.computer.state;

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);
  await Bun.sleep(10);

  const files = [...provider.files.keys()];

  await call(headers, 'DELETE', '/computer');

  const reset = (await call(headers, 'GET', '/computer')).body;

  const applied = [...provider.networks];

  await call(headers, 'PATCH', '/computer', { network: 'full' });

  expect({
    applied,
    files,
    network: network.body.network,
    reset,
    running,
    stopped,
  }).toEqual({
    applied: ['full', 'none'],
    files: [],
    network: 'none',
    reset: { computer: null, mac: null, network: 'none', provider: 'Foo' },
    running: {
      computer: { createdAt: '2026-01-01T00:00:00.000Z', state: 'running' },
      mac: null,
      network: 'full',
      provider: 'Foo',
    },
    stopped: 'stopped',
  });
});

test('suspending someone stops their computer', async () => {
  const headers = await signIn({ email: 'foo@corge.com', emailVerified: true });

  const provider = memoryProvider();

  useSandboxProvider(provider);

  script(
    toolCall('sandbox_write', { content: 'foo', path: 'bar.txt' }),
    fauxAssistantMessage('baz')
  );

  await chat(headers, { content: 'foo' });

  const admin = await signInAdmin();

  const { body } = await call(admin, 'GET', '/people');

  const { id } = body.people.find(
    ({ email }: { email: string }) => email === 'foo@corge.com'
  );

  await call(admin, 'PATCH', `/people/${id}`, { suspended: true });
  await call(admin, 'PATCH', `/people/${id}`, { suspended: false });

  await db.delete(schema.workspaceMember);

  expect([...provider.computers.values()]).toEqual(['stopped']);
});

async function computerProvider(headers: Headers) {
  return (await call(headers, 'GET', '/computer')).body.provider;
}

test('only the admin gets a computer unless everyone is allowed', async () => {
  useSandboxProvider(memoryProvider());

  env.LAB_COMPUTER_USERS = 'admin';

  expect({
    admin: await computerProvider(await signInAdmin()),
    user: await computerProvider(await signIn()),
  }).toEqual({ admin: 'Foo', user: null });
});

test('a computer is cleaned up after its user loses access to it', async () => {
  const headers = await signIn();

  const provider = memoryProvider();

  useSandboxProvider(provider);

  script(
    toolCall('sandbox_write', { content: 'foo', path: 'bar.txt' }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  env.LAB_COMPUTER_USERS = 'admin';

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);

  const files = [...provider.files.keys()];

  await call(headers, 'DELETE', '/profile');

  expect({ computers: [...provider.computers.keys()], files }).toEqual({
    computers: [],
    files: [],
  });
});

test('a chat or account whose computer cannot be cleaned up is kept', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    destroy: async () => {
      throw new Error('foo');
    },
    remove: async () => {
      throw new Error('foo');
    },
  });

  const id = await chat(headers, { content: 'bar' });

  await call(headers, 'DELETE', `/conversations/${id}`);

  const purged = await call(headers, 'DELETE', `/trash/conversation/${id}`);

  const deleted = await call(headers, 'DELETE', '/profile');

  const trash = await call(headers, 'GET', '/trash');

  expect({
    deleted,
    purged,
    trash: trash.body.items?.map((item: { id: number }) => item.id),
  }).toEqual({
    deleted: {
      body: { error: 'Couldn’t finish that. Try again.' },
      status: 500,
    },
    purged: {
      body: { error: 'Couldn’t finish that. Try again.' },
      status: 500,
    },
    trash: [id],
  });
});

test('a chat or project can’t be restored while it is deleted forever', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const project = body.project.id;

  const id = await chat(headers, { content: 'bar' });

  const inside = await chat(headers, { content: 'baz', projectId: project });

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/projects/${project}`);

  const pending = [`conversation/${id}`, `project/${project}`];

  const restored = new Array<unknown>();

  useSandboxProvider({
    ...memoryProvider(),
    remove: async () => {
      restored.push(
        await call(headers, 'POST', `/trash/${pending.shift()}/restore`)
      );
    },
  });

  const purged = [
    await call(headers, 'DELETE', `/trash/conversation/${id}`),
    await call(headers, 'DELETE', `/trash/project/${project}`),
  ];

  const { body: listed } = await call(headers, 'GET', '/projects');

  const chats = [
    await call(headers, 'GET', `/conversations/${id}`),
    await call(headers, 'GET', `/conversations/${inside}`),
  ];

  expect({
    chats: chats.map(({ status }) => status),
    projects: listed.projects,
    purged,
    restored,
  }).toEqual({
    chats: [404, 404],
    projects: [],
    purged: [
      { body: { chats: [id] }, status: 200 },
      { body: { chats: [inside] }, status: 200 },
    ],
    restored: [
      { body: { error: 'Not in the Trash' }, status: 404 },
      { body: { error: 'Not in the Trash' }, status: 404 },
    ],
  });
});

test('restoring waits for a delete that is finishing', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const project = body.project.id;

  const id = await chat(headers, { content: 'bar' });

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/projects/${project}`);

  const { conversation, conversationDeletion, project: projects } = schema;

  const restoring = await db.transaction(async (tx) => {
    await tx
      .update(conversation)
      .set({ projectId: null })
      .where(eq(conversation.id, id));

    await tx.delete(projects).where(eq(projects.id, project));

    const pending = [`conversation/${id}`, `project/${project}`].map((path) =>
      call(headers, 'POST', `/trash/${path}/restore`)
    );

    await Bun.sleep(100);

    await tx.insert(conversationDeletion).values({ id });

    return { pending };
  });

  const statuses = (await Promise.all(restoring.pending)).map(
    ({ status }) => status
  );

  expect(statuses).toEqual([404, 404]);
});
