import { schema } from '@lab/db';
import { expect, test } from 'bun:test';

import { idOf, signIn } from '../../test/auth';
import { db } from '../core/db';
import { toConversationId, toEntryId } from '../core/ids';
import { searchMessages } from './message-search';

const FIRST = 3_000_000;

test('message search covers own, followed and inherited messages, best match first', async () => {
  const [me, friend] = [await idOf(await signIn()), await idOf(await signIn())];

  const now = new Date();

  const chats: Record<
    string,
    Partial<typeof schema.conversation.$inferInsert> & {
      from?: string;
      messages?: string[];
    }
  > = {
    own: { messages: ['foo bar baz qux', 'foo foo foo', 'bar'] },
    weaker: { messages: ['foo'] },
    agent: { agent: 'foo', messages: ['foo foo'] },
    trashed: { deletedAt: now, messages: ['foo foo foo foo', 'foo'] },
    older: { from: 'trashed' },
    newer: { from: 'trashed' },
    followed: {
      messages: ['foo foo foo foo foo'],
      ownerId: friend,
      sharedAt: now,
    },
    unshared: { messages: ['foo'], ownerId: friend },
    stranger: { messages: ['foo'], ownerId: friend, sharedAt: now },
    inherited: { from: 'unshared', ownerId: friend, sharedAt: now },
  };

  const names = Object.keys(chats);

  const idFor = (name: string) =>
    toConversationId(FIRST + names.indexOf(name) * 10);

  await db.insert(schema.conversation).values(
    Object.entries(chats).map(
      ([name, { agent, deletedAt, from, ownerId = me, sharedAt }]) => ({
        agent,
        deletedAt,
        id: idFor(name),
        ownerId,
        sharedAt,
        ...(from && {
          branch: 'fork' as const,
          parentEntryId: toEntryId(idFor(from)),
          parentId: idFor(from),
        }),
      })
    )
  );

  await db.insert(schema.conversationMember).values(
    ['followed', 'inherited'].map((name) => ({
      conversationId: idFor(name),
      userId: me,
    }))
  );

  await db.insert(schema.messageText).values(
    Object.entries(chats).flatMap(([name, { messages = [], ownerId = me }]) =>
      messages.map((text, index) => ({
        conversationId: idFor(name),
        createdAt: new Date(Date.UTC(2026, 0, 1 + index)),
        entryId: toEntryId(idFor(name) + index),
        ownerId,
        role: 'user' as const,
        text,
      }))
    )
  );

  const nameOf = (id: number) => names[Math.floor((id - FIRST) / 10)];

  const found = async (
    options: Partial<Parameters<typeof searchMessages>[2]>
  ) =>
    (await searchMessages(me, 'foo', { limit: 50, ...options })).map(
      ({ entryId, id }) =>
        `${nameOf(id)}: ${nameOf(entryId)} ${(entryId - FIRST) % 10}`
    );

  const shared = await found({ shared: true });

  expect({
    limited: await found({ limit: 2, shared: true }),
    own: await found({ agents: false }),
    period: await found({
      agents: false,
      period: { after: '2026-01-02', timezone: 'UTC' },
    }),
    shared: shared.slice(0, 4),
    tied: new Set(shared.slice(4)),
    without: await found({ agents: false, exclude: idFor('own') }),
  }).toEqual({
    limited: ['followed: followed 0', 'newer: trashed 0'],
    own: ['newer: trashed 0', 'own: own 1', 'weaker: weaker 0'],
    period: ['own: own 1'],
    shared: [
      'followed: followed 0',
      'newer: trashed 0',
      'own: own 1',
      'agent: agent 0',
    ],
    tied: new Set(['inherited: unshared 0', 'weaker: weaker 0']),
    without: ['newer: trashed 0', 'weaker: weaker 0'],
  });
});
