import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { validator } from '../http/validator';
import { flushUsage } from './events';
import { readBudget, setBudget, usageReport } from './service';
import { spendSchema } from './spend';

const range = validator(
  'query',
  z.object({ days: z.coerce.number().int().min(1).max(365).default(30) })
);

const budgetBody = validator(
  'json',
  z.object({ limit: spendSchema.nullable() })
);

const usage = new Hono()
  .use(requireUser)
  .get('/budget', async (c) => {
    await flushUsage();

    return c.json(await readBudget(c.get('user').id));
  })
  .put('/budget', budgetBody, async (c) => {
    const { id } = c.get('user');

    const { limit } = c.req.valid('json');

    await setBudget(id, limit);

    return c.json(await readBudget(id));
  })
  .get('/', range, async (c) => {
    const { days } = c.req.valid('query');

    return c.json(await usageReport(c.get('user').id, days));
  });

export default usage;
