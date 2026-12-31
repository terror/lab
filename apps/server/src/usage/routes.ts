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

    return c.json(await readBudget(c.get('seat')));
  })
  .put('/budget', budgetBody, async (c) => {
    const seat = c.get('seat');

    const { limit } = c.req.valid('json');

    await setBudget(seat, limit);

    return c.json(await readBudget(seat));
  })
  .get('/', range, async (c) => {
    const { days } = c.req.valid('query');

    return c.json(await usageReport(c.get('seat'), days));
  });

export default usage;
