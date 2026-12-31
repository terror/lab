import { schema } from '@lab/db';
import type { ToolName } from '@lab/protocol/details';
import { and, eq, isNotNull } from 'drizzle-orm';
import { Hono } from 'hono';

import { requireUser } from '../account/auth';
import { db } from '../core/db';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { imagesAvailable } from '../images/service';
import { searchAvailable } from '../web/service';
import { flushToolUse } from './tool-use';

const FRESH_CHATS = 3;

const capabilities = new Hono().use(requireUser).get('/', async (c) => {
  const ownerId = c.get('user').id;

  await flushToolUse();

  const [used, saved, branched, chats, images, web] = await Promise.all([
    db
      .select({ tool: schema.toolUse.tool })
      .from(schema.toolUse)
      .where(eq(schema.toolUse.ownerId, ownerId)),
    db
      .select({ key: schema.artifactState.key })
      .from(schema.artifactState)
      .where(eq(schema.artifactState.ownerId, ownerId))
      .limit(1),
    db
      .select({ id: schema.conversation.id })
      .from(schema.conversation)
      .where(
        and(
          eq(schema.conversation.ownerId, ownerId),
          isNotNull(schema.conversation.parentId)
        )
      )
      .limit(1),
    db
      .select({ id: schema.conversation.id })
      .from(schema.conversation)
      .where(eq(schema.conversation.ownerId, ownerId))
      .limit(FRESH_CHATS),
    imagesAvailable(LEGACY_PATH_WORKSPACE),
    searchAvailable(LEGACY_PATH_WORKSPACE),
  ]);

  const tried = (name: ToolName) => used.some(({ tool }) => tool === name);

  return c.json({
    fresh: chats.length < FRESH_CHATS,
    ready: { images, web },
    tried: {
      apps: saved.length > 0,
      branches: branched.length > 0,
      helpers: tried('delegate'),
      images: tried('image_generate'),
      plan: tried('plan_update'),
      schedules: tried('schedule_create'),
    },
  });
});

export default capabilities;
