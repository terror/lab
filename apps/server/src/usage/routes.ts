import { Hono } from 'hono';
import { z } from 'zod';

import { requireMember } from '../account/members';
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
  .use(requireMember)
  .get('/budget', async (c) => {
    await flushUsage();

    return c.json(await readBudget(c.get('user').id));
  })
  .put('/budget', budgetBody, async (c) => {
    const user = c.get('user');

    const { limit } = c.req.valid('json');

    await setBudget(user.id, limit);

    return c.json(await readBudget(user.id));
  })
  .get('/', range, async (c) => {
    const user = c.get('user');

    const { days } = c.req.valid('query');

    return c.json(await usageReport(user.id, days));
  });

export default usage;
