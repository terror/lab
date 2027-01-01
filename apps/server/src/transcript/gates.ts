import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import type { Artifact } from '@lab/harness';
import type { ComputerPlace } from '@lab/protocol/details';
import type { SQL } from 'drizzle-orm';
import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';

import type { User } from '../account/auth';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import {
  type AppPlace,
  openApp,
  openChat,
  ownChat,
  ownedApp,
} from '../core/records';
import { found } from '../http/found';
import { readArtifact } from './artifacts';

const table = schema.conversation;

function chatGate(
  reach: (
    userId: string,
    id: ConversationId,
    artifactId?: string
  ) => SQL | undefined
) {
  return defineMiddleware<{
    Variables: {
      app: AppPlace;
      computer: ComputerPlace | null;
      conversation: Conversation;
      ownerId: string;
      pinned: boolean;
      projectId: number | null;
      shared: boolean;
      temporary: boolean;
      user: User;
    };
  }>(async (c, next) => {
    const [record] = await db
      .select({
        computer: table.computer,
        id: table.id,
        ownerId: table.ownerId,
        pinnedAt: table.pinnedAt,
        projectId: table.projectId,
        sharedAt: table.sharedAt,
        temporary: table.temporary,
      })
      .from(table)
      .where(
        reach(
          c.get('user').id,
          toConversationId(Number(c.req.param('id'))),
          c.req.param('artifactId')
        )
      );

    const conversation =
      record && (await harness().conversation(record.id, BACKGROUND_CONTEXT));

    if (!conversation) {
      throw new HTTPException(404, { message: 'Conversation not found' });
    }

    c.set('app', {
      artifactId: c.req.param('artifactId') ?? '',
      conversationId: record.id,
    });
    c.set('computer', record.computer);
    c.set('conversation', conversation);
    c.set('ownerId', record.ownerId);
    c.set('pinned', record.pinnedAt !== null);
    c.set('projectId', record.projectId);
    c.set('shared', record.sharedAt !== null);
    c.set('temporary', record.temporary);

    if (record.temporary) {
      c.header('Cache-Control', 'no-store');
    }

    await next();
  });
}

export const ownedChat = chatGate(ownChat);

export const readableChat = chatGate(openChat);

export const changeableApp = chatGate(ownedApp);

export const readableApp = chatGate(openApp);

export const artifact = defineMiddleware<{
  Variables: { app: AppPlace; artifact: Artifact };
}>(async (c, next) => {
  c.set('artifact', found(await readArtifact(c.var.app), 'App not found'));

  await next();
});
