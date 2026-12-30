import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import {
  artifactChat,
  call,
  chat,
  settle,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { type Person, person } from '../../test/people';
import { db } from '../core/db';

async function home({ headers }: Person) {
  return (await call(headers, 'GET', '/conversations/home')).body.apps;
}

test('apps stay on the home screen while they can be opened, and shared ones arrive there', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await artifactChat(owner.headers);

  await settle(id);

  const path = `/conversations/${id}/artifacts/bar`;

  const share = (people: Person[]) =>
    call(owner.headers, 'PUT', `${path}/people`, {
      people: people.map((one) => one.id),
    });

  const before = await home(owner);

  await call(owner.headers, 'PUT', `${path}/home`);
  await call(owner.headers, 'PUT', `${path}/home`);
  await share([member]);

  const added = [await home(owner), await home(member)];

  await call(member.headers, 'DELETE', `${path}/home`);
  await share([member]);

  const removed = await home(member);

  await call(member.headers, 'PUT', `${path}/home`);
  await share([]);

  const app = {
    artifactId: 'bar',
    conversationId: id,
    size: null,
    spots: { phone: null, wide: null },
    title: 'Baz',
  };

  expect({ added, before, removed, unshared: await home(member) }).toEqual({
    added: [[app], [app]],
    before: [],
    removed: [],
    unshared: [],
  });
});

test('Lab puts apps on the home page of whoever asks and takes them off', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await artifactChat(owner.headers);

  await settle(id);

  await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: [member.id],
  });

  const ask = async (shown: boolean) => {
    script(
      toolCall('artifact_home', { chat: id, id: 'bar', shown }),
      toolCall('artifact_list', {}),
      fauxAssistantMessage('done')
    );

    const own = await chat(member.headers, { content: 'foo' });

    return {
      member: (await home(member)).length,
      output: await toolOutputs(member.headers, own),
      owner: (await home(owner)).length,
    };
  };

  const day = new Date().toISOString().slice(0, 10);

  const listed = `id bar, chat ${id}, ${day}, shared by ${owner.name}`;

  expect([await ask(true), await ask(false)]).toEqual([
    {
      member: 1,
      output: [
        `"Baz" (bar) is on the user's home page.`,
        `"Baz" (${listed}, on the home page)`,
      ],
      owner: 0,
    },
    {
      member: 0,
      output: [`"Baz" (bar) is off the user's home page.`, `"Baz" (${listed})`],
      owner: 0,
    },
  ]);
});

test('where apps sit on the home page is kept for each person', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await artifactChat(owner.headers);

  await settle(id);

  const path = `/conversations/${id}/artifacts/bar`;

  await call(owner.headers, 'PUT', `${path}/home`);
  await call(owner.headers, 'PUT', `${path}/people`, { people: [member.id] });

  const wide = { height: 200, width: 300.5, x: -20, y: -10 };

  const phone = { height: 200, width: 360, x: 0, y: 0 };

  const arrange = (screen: string, spot: object) =>
    call(owner.headers, 'PATCH', '/conversations/home', {
      apps: [{ artifactId: 'bar', conversationId: id, spot }],
      screen,
    });

  await db
    .update(schema.appHome)
    .set({ height: 1, width: 3, x: 0, y: 6 })
    .where(eq(schema.appHome.userId, member.id));

  await arrange('wide', wide);
  await arrange('phone', phone);

  const app = {
    artifactId: 'bar',
    conversationId: id,
    size: null,
    title: 'Baz',
  };

  expect([await home(owner), await home(member)]).toEqual([
    [{ ...app, spots: { phone, wide } }],
    [
      {
        ...app,
        spots: {
          phone: null,
          wide: { height: 736 / 6 - 16, width: 352, x: 0, y: 736 },
        },
      },
    ],
  ]);
});

test('Lab arranges the home page, and resizes an app without moving it', async () => {
  const owner = await person();

  const { headers } = owner;

  const ids = [
    await artifactChat(headers),
    await artifactChat(headers),
    await artifactChat(headers),
  ];

  const [first = 0, second = 0, third = 0] = ids;

  await settle(ids[2]);

  const spots = {
    [first]: { height: 200, width: 500, x: 0, y: 400 },
    [second]: { height: 300, width: 300, x: 0, y: 0 },
  };

  for (const id of [first, second]) {
    await call(headers, 'PUT', `/conversations/${id}/artifacts/bar/home`);
  }

  const place = (screen: string) =>
    call(headers, 'PATCH', '/conversations/home', {
      apps: [first, second].map((id) => ({
        artifactId: 'bar',
        conversationId: id,
        spot: spots[id],
      })),
      screen,
    });

  await place('phone');
  await place('wide');

  const ask = async (...calls: ReturnType<typeof toolCall>[]) => {
    script(...calls, fauxAssistantMessage('done'));

    const output = await toolOutputs(
      headers,
      await chat(headers, { content: 'foo' })
    );

    const apps = (await home(owner)).map(
      ({
        conversationId,
        size,
        spots: { phone, wide },
      }: {
        conversationId: number;
        size: object;
        spots: { phone: object; wide: object };
      }) => ({ id: conversationId, phone, size, wide })
    );

    return { apps, output };
  };

  const sized = await ask(
    toolCall('artifact_home', {
      chat: first,
      id: 'bar',
      shown: true,
      size: 'small',
    })
  );

  const arranged = await ask(
    toolCall('artifact_arrange', { apps: [{ chat: 1_000_000, id: 'qux' }] }),
    toolCall('artifact_arrange', {
      apps: [{ chat: third, id: 'bar', size: 'wide' }],
    })
  );

  const small = { height: 232, width: 232 };

  expect({ arranged, sized }).toEqual({
    arranged: {
      apps: [
        {
          id: third,
          phone: null,
          size: { height: 360, width: 736 },
          wide: null,
        },
        {
          id: second,
          phone: null,
          size: { height: 300, width: 300 },
          wide: null,
        },
        { id: first, phone: null, size: small, wide: null },
      ],
      output: [
        'No artifact has the id "qux".',
        'The home page starts with "Baz".',
      ],
    },
    sized: {
      apps: [
        {
          id: first,
          phone: { height: 232, width: 172, x: 0, y: 400 },
          size: small,
          wide: { ...small, x: 0, y: 400 },
        },
        {
          id: second,
          phone: spots[second],
          size: null,
          wide: spots[second],
        },
      ],
      output: [`"Baz" (bar) is on the user's home page.`],
    },
  });
});
