import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { anotherWorkspace, call, create } from '../../test/client';
import { db } from './db';
import { owners } from './records';

test('deleted chats keep their owner and workspace for late usage', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const workspaceId = await anotherWorkspace();

  const [row] = await db
    .update(schema.conversation)
    .set({ workspaceId })
    .where(eq(schema.conversation.id, id))
    .returning({ ownerId: schema.conversation.ownerId });

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);

  expect(await owners([id])).toEqual(
    new Map([[id, { ownerId: row?.ownerId ?? '', workspaceId }]])
  );
});
