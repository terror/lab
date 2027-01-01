import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from './account/auth';
import { changelog as changes } from './docs/tools';
import { env } from './env';
import { validator } from './http/validator';

const query = validator('query', z.object({ since: z.iso.date().optional() }));

const changelog = new Hono()
  .get('/version', (c) => c.json({ version: env.RAILWAY_GIT_COMMIT_SHA }))
  .get('/changelog', requireUser, query, (c) => {
    const { since = changes[0]?.date ?? '' } = c.req.valid('query');

    return c.json(changes.filter(({ date }) => date >= since));
  });

export default changelog;
