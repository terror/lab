import { modelKeySchema, modelSchema } from '@lab/protocol/schemas';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireWorkspaceAdmin } from '../account/auth';
import { requireMember } from '../account/members';
import { LEGACY_PATH_WORKSPACE } from '../core/workspaces';
import { validator } from '../http/validator';
import { imageModelChoices, setImageModel } from '../images/service';
import {
  modelChoices,
  setAllowedModels,
  setDefaultModel,
} from '../models/models';
import { recentlyUsedModels } from '../usage/service';

const allowing = validator(
  'json',
  z.object({ allowed: z.array(modelKeySchema).min(1).max(5000).nullable() })
);

const workspace = new Hono()
  .use(requireMember)
  .use(requireWorkspaceAdmin)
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
      used: await recentlyUsedModels(LEGACY_PATH_WORKSPACE),
    })
  )
  .put('/models', allowing, async (c) => {
    await setAllowedModels(LEGACY_PATH_WORKSPACE, c.req.valid('json').allowed);

    return c.body(null, 204);
  });

export default workspace;
