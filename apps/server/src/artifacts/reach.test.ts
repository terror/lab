import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import {
  artifactChat,
  call,
  chat,
  create,
  settle,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { type Person, person } from '../../test/people';
import { db } from '../core/db';
import { appChat, reachableApps } from './reach';

async function sharedApp(owner: Person, people: Person[]) {
  const id = await artifactChat(owner.headers);

  await settle(id);

  await call(owner.headers, 'PUT', `/conversations/${id}/people`, {
    people: people.map((one) => one.id),
  });

  return id;
}

test('Lab uses an app someone shared from a chat of your own', async () => {
  const [owner, member] = await Promise.all([person(), person()]);

  const id = await sharedApp(owner, [member]);

  const state = `/conversations/${id}/artifacts/bar/state?key=foo`;

  await call(owner.headers, 'PUT', state, { value: '["foo"]' });

  script(
    toolCall('artifact_list', { query: 'baz' }),
    toolCall('artifact_state_read', { chat: id, id: 'bar' }),
    toolCall('artifact_state_update', {
      chat: id,
      edits: [{ new: '"foo","bar"', old: '"foo"' }],
      id: 'bar',
      key: 'foo',
    }),
    fauxAssistantMessage('done')
  );

  const own = await chat(member.headers, { content: 'foo' });

  const day = new Date().toISOString().slice(0, 10);

  expect({
    agent: await toolOutputs(member.headers, own),
    saved: (await call(owner.headers, 'GET', state)).body,
  }).toEqual({
    agent: [
      `"Baz" (id bar, chat ${id}, ${day}, shared by ${owner.name})`,
      '"Baz" (bar) saved:\n\nfoo: ["foo"]',
      'Changed "foo" in "Baz" (bar).',
    ],
    saved: { value: '["foo","bar"]' },
  });
});

test('Lab keeps to a chat’s own apps where others or coding agents write', async () => {
  const [owner, member, other] = await Promise.all([
    person(),
    person(),
    person(),
  ]);

  const hidden = await artifactChat(owner.headers);

  await settle(hidden);

  const shared = await sharedApp(owner, [member]);

  const agent = await create(owner.headers);

  await db
    .update(schema.conversation)
    .set({ agent: 'foo' })
    .where(eq(schema.conversation.id, agent));

  const [own, stranger] = [
    await create(owner.headers),
    await create(other.headers),
  ];

  async function reach(from: typeof own) {
    return {
      listed: (await reachableApps(from))
        .map((app) => app.chat)
        .toSorted((a, b) => a - b),
      opened: await Promise.all(
        [hidden, shared].map(async (to) => (await appChat(from, 'bar', to))?.id)
      ),
    };
  }

  expect({
    agent: await reach(agent),
    own: await reach(own),
    shared: await reach(shared),
    stranger: await reach(stranger),
  }).toEqual({
    agent: { listed: [], opened: [undefined, undefined] },
    own: { listed: [hidden, shared], opened: [hidden, shared] },
    shared: { listed: [], opened: [undefined, shared] },
    stranger: { listed: [], opened: [undefined, undefined] },
  });
});
