import { schema } from '@lab/db';
import { modelKeySchema, modelSchema } from '@lab/protocol/schemas';
import { and, eq, gte, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireAdmin, requireUser } from '../account/auth';
import { db } from '../core/db';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { validator } from '../http/validator';
import { imageModelChoices, setImageModel } from '../images/service';
import {
  modelChoices,
  setAllowedModels,
  setDefaultModel,
} from '../models/models';

const usage = schema.usageEvent;

function recentlyUsed() {
  return db
    .selectDistinct({ id: usage.model, provider: usage.provider })
    .from(usage)
    .where(
      and(
        eq(usage.kind, 'response'),
        gte(usage.createdAt, sql`now() - interval '30 days'`)
      )
    );
}

const allowing = validator(
  'json',
  z.object({ allowed: z.array(modelKeySchema).min(1).max(5000).nullable() })
);

const workspace = new Hono()
  .use(requireUser)
  .use(requireAdmin)
  .put('/default-model', validator('json', modelSchema), async (c) => {
    await setDefaultModel(LEGACY_PATH_WORKSPACE, c.req.valid('json'));

    return c.body(null, 204);
  })
  .get('/image-models', async (c) =>
    c.json(await imageModelChoices(LEGACY_PATH_WORKSPACE))
  )
  .put(
    '/image-model',
    validator('json', z.object({ id: z.string().min(1).max(200) })),
    async (c) => {
      await setImageModel(LEGACY_PATH_WORKSPACE, c.req.valid('json').id);

      return c.body(null, 204);
    }
  )
  .get('/models', async (c) =>
    c.json({
      ...(await modelChoices(LEGACY_PATH_WORKSPACE)),
      used: await recentlyUsed(),
    })
  )
  .put('/models', allowing, async (c) => {
    await setAllowedModels(LEGACY_PATH_WORKSPACE, c.req.valid('json').allowed);

    return c.body(null, 204);
  });

export default workspace;
