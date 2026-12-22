import { Hono } from 'hono';

import { requireAdmin, requireUser } from '../account/auth';
import { validator } from '../http/validator';
import { setDefaultModel } from '../models/models';
import { modelSchema } from '../schemas';

const workspace = new Hono()
  .use(requireUser)
  .use(requireAdmin)
  .put('/default-model', validator('json', modelSchema), async (c) => {
    await setDefaultModel(c.req.valid('json'));

    return c.body(null, 204);
  });

export default workspace;
